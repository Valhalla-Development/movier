import type { IFoundedPersonDetails, IPerson, IRequestOptions } from "./interfaces";
import { IMDBPathType } from "./literals";
import { MovierError } from "./MovierError";
import type { SearchPersonByNameOptions } from "./personSearcher";
import { searchPersonByName } from "./personSearcher";
import { IMDBPersonDetailsResolver } from "./resolvers/IMDBPersonDetailsResolver";
import { convertIMDBTitleIdToUrl } from "./utils/convertIMDBTitleIdToUrl";

export async function getPersonDetailsByUrl(
    personUrl: string,
    options?: IRequestOptions
): Promise<IPerson> {
    const resolver = new IMDBPersonDetailsResolver(personUrl);
    const person = await resolver.getDetails(options);
    if (!person) {
        throw new MovierError("NOT_FOUND", `IMDb person ${resolver.sourceId} was not found`);
    }
    return person;
}

export function getPersonDetailsByFoundedPersonDetails(
    foundedPersonDetails: IFoundedPersonDetails,
    options?: IRequestOptions
): Promise<IPerson> {
    return getPersonDetailsByUrl(foundedPersonDetails.url, options);
}

export async function getPersonDetailsByName(
    personName: string,
    options: SearchPersonByNameOptions = {}
): Promise<IPerson> {
    const [match] = await searchPersonByName(personName, { ...options, limit: 1 });
    if (!match) {
        throw new MovierError("NOT_FOUND", `No person matched '${personName}'`);
    }
    return getPersonDetailsByFoundedPersonDetails(match, {
        signal: options.signal,
        timeoutMs: options.timeoutMs,
    });
}

export async function getPersonDetailsByIMDBId(
    personId: string,
    options?: IRequestOptions
): Promise<IPerson> {
    return await getPersonDetailsByUrl(
        convertIMDBTitleIdToUrl(personId, IMDBPathType.Name),
        options
    );
}
