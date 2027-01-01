import { TMDB_IMAGE_BASE_URL } from "./constants";
import type { IRequestOptions } from "./interfaces";
import { MovierError } from "./MovierError";
import { graphqlRequest, tmdbGetRequest } from "./requestClient";
import { isIMDBId } from "./utils/imdb";
import { selectedKeys } from "./utils/selection";
import type { TMDBCredentials } from "./utils/tmdbAuth";
import { tmdbCredential } from "./utils/tmdbAuth";

export interface MovieRating {
    source: "imdb" | "tmdb";
    value: number;
    votes: number;
}

export interface MediaFields {
    episodeTitle?: string;
    imdbId?: string;
    poster?: string;
    rating?: MovieRating;
    still?: string;
    title?: string;
    tmdbId?: number;
    year?: number;
}

export type MediaLookup = { imdbId?: string; tmdbId?: number } & (
    | { type: "movie" | "series" }
    | { type: "episode"; season: number; episode: number }
);

export interface MetadataOptions extends IRequestOptions, TMDBCredentials {
    language?: string;
    select?: Partial<Record<keyof MediaFields, boolean>>;
}

export interface MetadataIssue {
    code:
        | "unauthorized"
        | "rate_limited"
        | "timeout"
        | "unavailable"
        | "missing"
        | "ambiguous"
        | "invalid"
        | "mismatch"
        | "unconfigured";
    provider: "imdb" | "tmdb";
    resource: "rating" | "find" | "movie" | "series" | "season" | "episode";
    retryAfterSeconds?: number;
    retryable: boolean;
    status?: number;
}

export interface MediaMetadata extends MediaFields {
    issues: MetadataIssue[];
    retryAfterSeconds?: number;
    status: "ok" | "partial" | "unavailable" | "missing";
}

type Row = Record<string, unknown>;
function record(value: unknown): value is Row {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function positive(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function score(
    value: unknown,
    votes: unknown,
    source: MovieRating["source"]
): MovieRating | undefined {
    if (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value > 0 &&
        value <= 10 &&
        positive(votes)
    ) {
        return { value, votes, source };
    }
}

function image(value: unknown) {
    if (
        typeof value === "string" &&
        /^\/[\w.-]+$/u.test(value) &&
        value !== "/." &&
        value !== "/.."
    ) {
        return TMDB_IMAGE_BASE_URL + value;
    }
}

function label(value: unknown) {
    return typeof value === "string" ? value.trim() || undefined : undefined;
}

function year(value: unknown) {
    if (typeof value === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/u.test(value)) {
        return Number(value.slice(0, 4));
    }
}

const ratingQuery = `query MovieRating($id: ID!) {
    title(id: $id) { id ratingsSummary { aggregateRating voteCount } }
}`;

function validate(input: MediaLookup, language: string) {
    if (!["movie", "series", "episode"].includes(input.type)) {
        throw new TypeError("Invalid media type");
    }
    if (
        input.imdbId !== undefined &&
        !(isIMDBId(input.imdbId, "tt") && /^tt\d{7,12}$/u.test(input.imdbId))
    ) {
        throw new TypeError("Invalid IMDb title ID");
    }
    if (input.tmdbId !== undefined && !positive(input.tmdbId)) {
        throw new TypeError("Invalid TMDB ID");
    }
    if (!(input.imdbId || input.tmdbId)) {
        throw new TypeError("An IMDb or TMDB ID is required");
    }
    if (
        input.type === "episode" &&
        !(Number.isSafeInteger(input.season) && input.season >= 0 && positive(input.episode))
    ) {
        throw new RangeError("Invalid season or episode");
    }
    if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(language)) {
        throw new TypeError("Invalid language");
    }
}

function failureCode(error: MovierError): MetadataIssue["code"] {
    switch (error.status) {
        case 401:
        case 403:
            return "unauthorized";
        case 404:
            return "missing";
        case 429:
            return "rate_limited";
        default:
            if (error.code === "TIMEOUT") {
                return "timeout";
            }
            if (error.code === "INVALID_RESPONSE") {
                return "invalid";
            }
            return "unavailable";
    }
}

function report(
    issues: MetadataIssue[],
    resource: MetadataIssue["resource"],
    code: MetadataIssue["code"],
    error?: MovierError
) {
    const retryable = ["timeout", "unavailable", "rate_limited", "invalid"].includes(code);
    issues.push({
        resource,
        provider: resource === "rating" ? "imdb" : "tmdb",
        code,
        retryable,
        status: error?.status,
        retryAfterSeconds: error?.retryAfterSeconds,
    });
}

async function attempt<T>(
    issues: MetadataIssue[],
    resource: MetadataIssue["resource"],
    signal: AbortSignal | undefined,
    run: () => Promise<T>
) {
    signal?.throwIfAborted();
    try {
        const result = await run();
        signal?.throwIfAborted();
        return result;
    } catch (error) {
        signal?.throwIfAborted();
        if (!(error instanceof MovierError)) {
            throw error;
        }
        report(issues, resource, failureCode(error), error);
    }
}

function ratingIdentityError(data: unknown) {
    if (!record(data)) {
        return "invalid";
    }
    if (data.title === null) {
        return "missing";
    }
    return record(data.title) && isIMDBId(data.title.id, "tt") ? "mismatch" : "invalid";
}

async function imdbRating(id: string, request: IRequestOptions, issues: MetadataIssue[]) {
    const data = await attempt(issues, "rating", request.signal, () =>
        graphqlRequest<unknown>(ratingQuery, { id }, request)
    );
    if (data === undefined) {
        return;
    }
    if (!(record(data) && record(data.title)) || data.title.id !== id) {
        report(issues, "rating", ratingIdentityError(data));
        return;
    }
    const rates = data.title.ratingsSummary;
    if (!record(rates)) {
        return;
    }
    return score(rates.aggregateRating, rates.voteCount, "imdb");
}

type Read = (
    resource: MetadataIssue["resource"],
    path: string,
    params?: Record<string, string>
) => Promise<Row | undefined>;

async function findId(input: MediaLookup, read: Read, issues: MetadataIssue[]) {
    if (!input.imdbId) {
        return { id: input.tmdbId };
    }
    const result = await read("find", `/find/${input.imdbId}`, { external_source: "imdb_id" });
    if (!result) {
        return;
    }
    const rows = result[input.type === "movie" ? "movie_results" : "tv_results"];
    if (!Array.isArray(rows)) {
        report(issues, "find", "invalid");
        return;
    }
    if (rows.length !== 1) {
        report(issues, "find", rows.length ? "ambiguous" : "missing");
        return;
    }
    const [row] = rows;
    if (!(record(row) && positive(row.id))) {
        report(issues, "find", "invalid");
        return;
    }
    if (
        (input.tmdbId !== undefined && input.tmdbId !== row.id) ||
        (row.imdb_id !== undefined && row.imdb_id !== null && row.imdb_id !== input.imdbId)
    ) {
        report(issues, "find", "mismatch");
        return;
    }
    return { id: row.id, summary: row };
}

function readSeason(
    data: MediaFields,
    season: Row,
    input: Extract<MediaLookup, { type: "episode" }>,
    issues: MetadataIssue[]
) {
    if (
        (season.season_number !== undefined && season.season_number !== input.season) ||
        (season.show_id !== undefined && season.show_id !== data.tmdbId)
    ) {
        report(issues, "season", "mismatch");
        return;
    }
    data.poster = image(season.poster_path) || data.poster;
    if (!Array.isArray(season.episodes)) {
        report(issues, "season", "invalid");
        return;
    }
    const matches = season.episodes.filter(
        (item) => record(item) && item.episode_number === input.episode
    );
    const [episode] = matches;
    if (matches.length !== 1 || !record(episode)) {
        report(issues, "episode", matches.length ? "ambiguous" : "missing");
        return;
    }
    if (
        (episode.season_number !== undefined && episode.season_number !== input.season) ||
        (episode.show_id !== undefined && episode.show_id !== data.tmdbId)
    ) {
        report(issues, "episode", "mismatch");
        return;
    }
    data.episodeTitle = label(episode.name);
    data.still = image(episode.still_path);
}

async function seriesDetails(
    input: MediaLookup,
    id: number,
    read: Read,
    keys: Set<keyof MediaFields>,
    issues: MetadataIssue[]
) {
    const path = `/tv/${id}`;
    const gallery =
        input.type === "episode" &&
        (keys.has("poster") || keys.has("episodeTitle") || keys.has("still"));
    const showNeeded =
        keys.has("title") ||
        keys.has("year") ||
        keys.has("poster") ||
        (keys.has("imdbId") && !input.imdbId);
    const [show, season] = await Promise.all([
        showNeeded
            ? read("series", path, input.imdbId ? {} : { append_to_response: "external_ids" })
            : undefined,
        gallery ? read("season", `${path}/season/${input.season}`) : undefined,
    ]);
    const data: MediaFields = { tmdbId: id, imdbId: input.imdbId };
    const external = record(show?.external_ids) ? show.external_ids.imdb_id : undefined;
    if (
        show &&
        (show.id !== id ||
            (input.imdbId &&
                external !== undefined &&
                external !== null &&
                external !== input.imdbId))
    ) {
        report(issues, "series", "mismatch");
    } else if (show) {
        data.title = label(show.name) ?? label(show.original_name);
        data.year = year(show.first_air_date);
        data.poster = image(show.poster_path);

        if (isIMDBId(external, "tt")) {
            data.imdbId = external;
        }
    }
    if (season && input.type === "episode") {
        readSeason(data, season, input, issues);
    }
    return data;
}

function coversSelection(row: Row, keys: Set<keyof MediaFields>) {
    return (
        (!keys.has("title") || !!label(row.title)) &&
        (!keys.has("poster") || !!image(row.poster_path)) &&
        (!keys.has("year") || !!year(row.release_date)) &&
        (!keys.has("rating") || !!score(row.vote_average, row.vote_count, "tmdb"))
    );
}

async function catalog(
    input: MediaLookup,
    read: Read,
    keys: Set<keyof MediaFields>,
    issues: MetadataIssue[]
) {
    const match = await findId(input, read, issues);
    if (!match?.id) {
        return {};
    }
    const { id } = match;
    if (input.type !== "movie") {
        return seriesDetails(input, id, read, keys, issues);
    }
    const data: MediaFields = { tmdbId: id, imdbId: input.imdbId };
    if (
        !["title", "year", "poster", "rating"].some((key) => keys.has(key as keyof MediaFields)) &&
        (!keys.has("imdbId") || input.imdbId)
    ) {
        return data;
    }
    const { summary } = match;
    const movie =
        summary && coversSelection(summary, keys)
            ? summary
            : ((await read("movie", `/movie/${id}`)) ?? summary);
    if (!movie) {
        return data;
    }
    if (
        movie.id !== id ||
        (input.imdbId &&
            movie.imdb_id !== undefined &&
            movie.imdb_id !== null &&
            movie.imdb_id !== input.imdbId)
    ) {
        report(issues, "movie", "mismatch");
        return {};
    }
    return {
        ...data,
        imdbId: isIMDBId(movie.imdb_id, "tt") ? movie.imdb_id : input.imdbId,
        title: label(movie.title) ?? label(movie.original_title),
        year: year(movie.release_date),
        poster: image(movie.poster_path),
        rating: score(movie.vote_average, movie.vote_count, "tmdb"),
    };
}

function finish(
    keys: Set<keyof MediaFields>,
    data: MediaFields,
    issues: MetadataIssue[]
): MediaMetadata {
    const fields = Object.fromEntries(
        [...keys].filter((key) => data[key] !== undefined).map((key) => [key, data[key]])
    );
    const hasContent = Object.keys(fields).some((key) => key !== "imdbId" && key !== "tmdbId");

    const retry = issues.filter((issue) => issue.retryable);
    let status: MediaMetadata["status"] = "ok";
    if (issues.length) {
        status = issues.every((issue) => issue.code === "missing") ? "missing" : "unavailable";
        if (hasContent) {
            status = "partial";
        }
    }
    return {
        ...fields,
        status,
        issues,
        ...(retry.length && {
            retryAfterSeconds: Math.max(60, ...retry.map((issue) => issue.retryAfterSeconds ?? 0)),
        }),
    };
}

const commonFields: (keyof MediaFields)[] = ["title", "year", "poster", "tmdbId", "imdbId"];

export async function getMediaMetadata(
    input: MediaLookup,
    options: MetadataOptions = {}
): Promise<MediaMetadata> {
    const language = options.language ?? "en-US";
    validate(input, language);
    const token = tmdbCredential(options);
    const request = operationRequest(options);
    try {
        return await lookup(input, options, request, token, language);
    } catch (error) {
        options.signal?.throwIfAborted();
        if (request.signal.aborted) {
            // biome-ignore lint/style/useErrorCause: Provider errors can contain authorization headers.
            throw new MovierError("TIMEOUT", "Media metadata deadline exceeded");
        }
        throw error;
    }
}

async function lookup(
    input: MediaLookup,
    options: MetadataOptions,
    request: Required<IRequestOptions>,
    token: ReturnType<typeof tmdbCredential>,
    language: string
) {
    const issues: MetadataIssue[] = [];
    const keys = selection(input, options);
    const read: Read = (resource, path, params) =>
        attempt(issues, resource, request.signal, async () => {
            const reply = await tmdbGetRequest<unknown>(
                path,
                token,
                { language, ...params },
                request
            );
            if (!record(reply)) {
                throw new MovierError("INVALID_RESPONSE", "Invalid TMDB data");
            }
            return reply;
        });
    const rate = input.type === "movie" && keys.has("rating");
    const useCatalog =
        [...keys].some(
            (key) =>
                key !== "rating" &&
                !((key === "imdbId" && input.imdbId) || (key === "tmdbId" && input.tmdbId))
        ) || !!(rate && !input.imdbId);
    const [primary, data]: [MovieRating | undefined, MediaFields] = await Promise.all([
        rate && input.imdbId ? imdbRating(input.imdbId, request, issues) : undefined,
        token && useCatalog ? catalog(input, read, keys, issues) : { tmdbId: input.tmdbId },
    ]);
    if (rate && !primary && token && !useCatalog) {
        Object.assign(data, await catalog(input, read, keys, issues));
    }
    if (rate && !input.imdbId && data.imdbId) {
        data.rating = (await imdbRating(data.imdbId, request, issues)) ?? data.rating;
    }
    if (rate && !primary && !data.rating && !issues.length) {
        report(issues, "rating", "missing");
    }
    if (primary) {
        data.rating = primary;
    }
    if (!token && useCatalog) {
        report(issues, input.type === "movie" ? "movie" : "series", "unconfigured");
    }
    request.signal.throwIfAborted();
    reportEmptySelection(keys, data, input, issues);
    return finish(
        keys,
        { ...data, imdbId: input.imdbId ?? data.imdbId, tmdbId: data.tmdbId },
        issues
    );
}

function operationRequest({ timeoutMs = 15_000, signal }: IRequestOptions) {
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
        throw new RangeError("Invalid timeoutMs");
    }
    signal?.throwIfAborted();
    const deadline = AbortSignal.timeout(timeoutMs);
    const request = { timeoutMs, signal: signal ? AbortSignal.any([signal, deadline]) : deadline };
    return request;
}

function selection(input: MediaLookup, options: MetadataOptions) {
    const fields = [...commonFields];
    if (input.type === "movie") {
        fields.push("rating");
    }
    if (input.type === "episode") {
        fields.push("episodeTitle", "still");
    }
    const keys = new Set(selectedKeys(fields, options.select));
    return keys;
}

function reportEmptySelection(
    keys: Set<keyof MediaFields>,
    data: MediaFields,
    input: MediaLookup,
    issues: MetadataIssue[]
) {
    if (issues.length) {
        return;
    }
    const requested = [...keys].filter((key) => key !== "imdbId" && key !== "tmdbId");
    if (requested.length && requested.every((key) => data[key] === undefined)) {
        report(issues, input.type, "missing");
    }
}
