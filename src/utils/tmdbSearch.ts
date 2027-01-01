import { TMDB_IMAGE_BASE_URL } from "../constants";
import type { IFoundedPersonDetails, IRequestOptions } from "../interfaces";
import { IMDBPathType, Source } from "../literals";
import { MovierError } from "../MovierError";
import { tmdbGetRequest } from "../requestClient";
import { convertIMDBTitleIdToUrl } from "./convertIMDBTitleIdToUrl";
import { isIMDBId } from "./imdb";
import { searchText } from "./searchQuery";
import type { TMDBCredentials } from "./tmdbAuth";
import { tmdbCredential } from "./tmdbAuth";

const MAX_RESULTS = 25;
const MAX_CONCURRENT_LOOKUPS = 4;

export interface TMDBSearchOptions extends IRequestOptions, TMDBCredentials {
    /** Maximum number of unique IMDb matches from this page, from 1 to 25. */
    limit?: number;
    /** TMDB results page, from 1 to 500. Defaults to 1. */
    page?: number;
}

export function prepareTMDBSearch(
    queryName: string,
    {
        tmdbApiKey,
        tmdbReadAccessToken,
        limit = MAX_RESULTS,
        page = 1,
        signal,
        timeoutMs,
    }: TMDBSearchOptions,
    kind: "person" | "title"
) {
    const token = tmdbCredential({ tmdbApiKey, tmdbReadAccessToken });
    if (!token) {
        const errorMessage = `TMDB Read Access Token is required for ${kind} search. Create one at https://www.themoviedb.org/settings/api and pass it via { tmdbReadAccessToken }.`;
        console.error(errorMessage);
        throw new Error(errorMessage);
    }
    const query = searchText(queryName);
    if (!query) {
        throw new TypeError("Search query must be a non-empty string.");
    }
    if (!Number.isInteger(page) || page < 1 || page > 500) {
        throw new RangeError("page must be an integer from 1 to 500.");
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
        throw new RangeError(`limit must be an integer from 1 to ${MAX_RESULTS}.`);
    }
    signal?.throwIfAborted();
    return { query, page, limit, token, request: { signal, timeoutMs } };
}

export function searchResults<T>(response: { results?: T[] } | null) {
    if (!Array.isArray(response?.results)) {
        throw new MovierError(
            "INVALID_RESPONSE",
            "TMDB search response is missing its result list"
        );
    }
    return response.results;
}

export function tmdbImageUrl(path: unknown) {
    return typeof path === "string" && path.startsWith("/") ? TMDB_IMAGE_BASE_URL + path : "";
}

export function popularityBonus(popularity: unknown, divisor = 1) {
    return typeof popularity === "number" && Number.isFinite(popularity)
        ? Math.min(10, Math.max(0, Math.round(popularity / divisor)))
        : 0;
}

type SourceFields = Pick<IFoundedPersonDetails, "source" | "url">;
export interface TMDBCandidate<T> {
    details: Omit<T, keyof SourceFields>;
    path: string;
}

async function lookupIMDBId(
    path: string,
    { token, request }: ReturnType<typeof prepareTMDBSearch>
) {
    const ids = await tmdbGetRequest<{ imdb_id?: string | null } | null>(
        `${path}/external_ids`,
        token,
        undefined,
        request
    );
    return ids?.imdb_id;
}

function isFatalLookupError(error: unknown) {
    if (typeof error !== "object" || !error || !("status" in error)) {
        return false;
    }
    return error.status === 401 || error.status === 403 || error.status === 429;
}

function isUnavailable(result: PromiseSettledResult<unknown>) {
    if (result.status !== "rejected" || !(result.reason instanceof MovierError)) {
        return false;
    }
    const { code, status } = result.reason;
    return code === "TIMEOUT" || code === "NETWORK_ERROR" || (status && status >= 500);
}

function rankCandidates<T extends { matchScore: number }>(
    candidates: { details: T; path: string }[]
) {
    // Rank first so single-result lookups rarely need more than one external ID request.
    const ranked = candidates.sort((a, b) => b.details.matchScore - a.details.matchScore);
    const unique = new Map<string, T>();
    for (const { path, details } of ranked) {
        if (!unique.has(path)) {
            unique.set(path, details);
        }
    }
    return [...unique].slice(0, MAX_RESULTS);
}

export async function resolveTMDBResults<T extends { matchScore: number }>(
    candidates: { details: T; path: string }[],
    type: IMDBPathType,
    options: ReturnType<typeof prepareTMDBSearch>
) {
    const pending = rankCandidates(candidates);
    const prefix = type === IMDBPathType.Title ? "tt" : "nm";
    options.request.signal?.throwIfAborted();
    const results: (T & SourceFields)[] = [];
    const seen = new Set<string>();
    let firstError: unknown;
    let failedBatches = 0;
    while (pending.length && results.length < options.limit && failedBatches < 2) {
        const size = Math.min(MAX_CONCURRENT_LOOKUPS, options.limit - results.length);
        const batch = pending.splice(0, size);
        // biome-ignore lint/performance/noAwaitInLoops: Each batch depends on the number of usable IMDb IDs in the previous one.
        const ids = await Promise.allSettled(batch.map(([path]) => lookupIMDBId(path, options)));
        options.request.signal?.throwIfAborted();
        // One transient failure can recover. Avoid waiting a full timeout for every
        // remaining candidate during an outage, especially on single-result searches.
        failedBatches = ids.every(isUnavailable) ? failedBatches + 1 : 0;
        for (const [index, id] of ids.entries()) {
            if (id.status === "rejected") {
                if (isFatalLookupError(id.reason)) {
                    throw id.reason;
                }
                firstError ??= id.reason;
                continue;
            }
            const sourceId = id.value;
            if (!isIMDBId(sourceId, prefix) || seen.has(sourceId)) {
                continue;
            }
            seen.add(sourceId);
            const url = convertIMDBTitleIdToUrl(sourceId, type);
            results.push({
                ...batch[index][1],
                source: { sourceId, sourceType: Source.IMDB, sourceUrl: url },
                url,
            });
        }
    }
    // Preserve useful matches when one lookup fails, but never conceal a complete outage.
    if (firstError && !results.length) {
        throw firstError;
    }
    return results;
}
