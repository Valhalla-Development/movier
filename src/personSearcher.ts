import type { IFoundedPersonDetails } from "./interfaces";
import { TMDBPersonSearchResolver } from "./resolvers/TMDBPersonSearchResolver";
import type { TMDBSearchOptions } from "./utils/tmdbSearch";

export interface SearchPersonByNameOptions extends TMDBSearchOptions {
    exactMatch?: boolean;
}

export function searchPersonByName(
    queryName: string,
    options: SearchPersonByNameOptions = {}
): Promise<IFoundedPersonDetails[]> {
    return new TMDBPersonSearchResolver(queryName, options).getResult();
}
