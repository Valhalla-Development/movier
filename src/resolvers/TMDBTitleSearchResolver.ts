import type { IFoundedTitleDetails, ITitleSearchResolver } from "../interfaces";
import { IMDBPathType, TitleMainType } from "../literals";
import { tmdbGetRequest } from "../requestClient";
import type { SearchTitleByNameOptions } from "../titleSearcher";
import { parseTitleQuery, searchText } from "../utils/searchQuery";
import type { TMDBCandidate } from "../utils/tmdbSearch";
import {
    popularityBonus,
    prepareTMDBSearch,
    resolveTMDBResults,
    searchResults,
    tmdbImageUrl,
} from "../utils/tmdbSearch";

export class TMDBTitleSearchResolver implements ITitleSearchResolver {
    private readonly queryName: string;
    private readonly options: SearchTitleByNameOptions;

    constructor(queryName: string, options: SearchTitleByNameOptions = {}) {
        this.queryName = queryName;
        this.options = { ...options };
    }

    async getResult(): Promise<IFoundedTitleDetails[]> {
        const search = prepareTMDBSearch(this.queryName, this.options, "title");
        const { nameWithoutYear, requestedYear } = parseTitleQuery(search.query, this.options.year);
        const ambiguous =
            requestedYear !== null &&
            this.options.year === undefined &&
            !search.query.endsWith(")");
        if (ambiguous) {
            const literal = await this.candidates(search, search.query, null, true);
            if (literal.length) {
                return resolveTMDBResults(literal, IMDBPathType.Title, search);
            }
        }
        const matches = await this.candidates(
            search,
            nameWithoutYear,
            requestedYear,
            false,
            ambiguous
        );
        return resolveTMDBResults(matches, IMDBPathType.Title, search);
    }

    private async candidates(
        search: ReturnType<typeof prepareTMDBSearch>,
        term: string,
        requestedYear: number | null,
        literal: boolean,
        strictYear = false
    ) {
        search.request.signal?.throwIfAborted();
        const response = await tmdbGetRequest<{
            results?: (TMDBMultiSearchResult | null)[];
        } | null>(
            "/search/multi",
            search.token,
            { query: term, page: search.page },
            search.request
        );
        const candidates: TMDBCandidate<IFoundedTitleDetails>[] = [];
        const query = term.toLowerCase();
        for (const item of searchResults(response)) {
            if (!item) {
                continue;
            }
            const candidate = this.buildCandidate(
                item,
                query,
                requestedYear,
                candidates.length,
                literal || !!this.options.exactMatch
            );
            if (candidate && (!strictYear || candidate.details.titleYear === requestedYear)) {
                candidates.push(candidate);
            }
        }
        return candidates;
    }

    private buildCandidate(
        item: TMDBMultiSearchResult,
        query: string,
        requestedYear: number | null,
        index: number,
        literal: boolean
    ): TMDBCandidate<IFoundedTitleDetails> | undefined {
        const { specificType, year } = this.options;
        if (item.media_type !== "movie" && item.media_type !== "tv") {
            return;
        }
        if (!Number.isSafeInteger(item.id) || item.id < 1) {
            return;
        }
        const titleType = item.media_type === "tv" ? TitleMainType.Series : TitleMainType.Movie;
        if (specificType && titleType !== specificType) {
            return;
        }
        const original = searchText(item.original_title ?? item.original_name);
        const name = searchText(item.title ?? item.name) || original;
        const requireExact = literal;
        if (
            !name ||
            (requireExact && name.toLowerCase() !== query && original.toLowerCase() !== query)
        ) {
            return;
        }
        const date = searchText(item.release_date ?? item.first_air_date);
        const titleYear = Number(/^\d{4}/u.exec(date)?.[0] ?? 0);
        if (year && titleYear !== year) {
            return;
        }
        // A year in the query is a ranking hint. An explicit year is a strict filter.
        const yearBonus = requestedYear && requestedYear === titleYear ? 40 : 0;
        return {
            path: `/${item.media_type}/${item.id}`,
            details: {
                name,
                aka: original === name ? "" : original,
                titleYear,
                titleType,
                matchScore:
                    Math.max(1, 20 - index) + yearBonus + 3 + popularityBonus(item.popularity, 10),
                thumbnailImageUrl: tmdbImageUrl(item.poster_path),
            },
        };
    }
}

interface TMDBMultiSearchResult {
    first_air_date?: string;
    id: number;
    media_type?: "movie" | "tv" | "person";
    name?: string;
    original_name?: string;
    original_title?: string;
    popularity?: number;
    poster_path?: string | null;
    release_date?: string;
    title?: string;
}
