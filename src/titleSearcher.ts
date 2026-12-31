import type { IFoundedTitleDetails } from "./interfaces";
import type { TitleMainType } from "./literals";
import { TMDBTitleSearchResolver } from "./resolvers/TMDBTitleSearchResolver";
import type { TMDBSearchOptions } from "./utils/tmdbSearch";

export interface SearchTitleByNameOptions extends TMDBSearchOptions {
    exactMatch?: boolean;
    specificType?: TitleMainType;
    /** Filter by release year. Set null to keep a trailing year in the title literally. */
    year?: number | null;
}

export function searchTitleByName(
    queryName: string,
    options: SearchTitleByNameOptions = {}
): Promise<IFoundedTitleDetails[]> {
    return new TMDBTitleSearchResolver(queryName, options).getResult();
}
