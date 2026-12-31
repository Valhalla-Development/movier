import type { IFoundedPersonDetails, IPersonSearchResolver } from "../interfaces";
import { IMDBPathType } from "../literals";
import type { SearchPersonByNameOptions } from "../personSearcher";
import { tmdbGetRequest } from "../requestClient";
import { searchText } from "../utils/searchQuery";
import type { TMDBCandidate } from "../utils/tmdbSearch";
import {
    popularityBonus,
    prepareTMDBSearch,
    resolveTMDBResults,
    tmdbImageUrl,
} from "../utils/tmdbSearch";

export class TMDBPersonSearchResolver implements IPersonSearchResolver {
    private readonly queryName: string;
    private readonly options: SearchPersonByNameOptions;

    constructor(queryName: string, options: SearchPersonByNameOptions = {}) {
        this.queryName = queryName;
        this.options = { ...options };
    }

    async getResult(): Promise<IFoundedPersonDetails[]> {
        const search = prepareTMDBSearch(this.queryName, this.options, "person");
        const response = await tmdbGetRequest<{
            results?: (TMDBPersonSearchResult | null)[];
        } | null>(
            "/search/person",
            search.token,
            { query: search.query, page: search.page },
            search.request
        );
        const candidates: TMDBCandidate<IFoundedPersonDetails>[] = [];
        const query = search.query.toLowerCase();
        for (const item of Array.isArray(response?.results) ? response.results : []) {
            if (!(item && Number.isSafeInteger(item.id)) || item.id < 1) {
                continue;
            }
            const name = searchText(item.name);
            if (!name || (this.options.exactMatch && name.toLowerCase() !== query)) {
                continue;
            }
            candidates.push({
                path: `/person/${item.id}`,
                details: {
                    matchScore:
                        Math.max(1, 20 - candidates.length) + popularityBonus(item.popularity),
                    name,
                    thumbnailImageUrl: tmdbImageUrl(item.profile_path),
                },
            });
        }
        return resolveTMDBResults(candidates, IMDBPathType.Name, search);
    }
}

interface TMDBPersonSearchResult {
    id: number;
    name?: string;
    popularity?: number;
    profile_path?: string | null;
}
