import type {
    IFoundedPersonDetails,
    IPersonDetailsResolverOptions,
    PersonResult,
    PersonSelection,
} from "./interfaces";
import { IMDBPathType } from "./literals";
import { MovierError } from "./MovierError";
import type { SearchPersonByNameOptions } from "./personSearcher";
import { searchPersonByName } from "./personSearcher";
import { IMDBPersonDetailsResolver } from "./resolvers/IMDBPersonDetailsResolver";
import { convertIMDBTitleIdToUrl } from "./utils/convertIMDBTitleIdToUrl";

export async function getPersonDetailsByUrl<
    const S extends PersonSelection | undefined = undefined,
>(personUrl: string, options?: IPersonDetailsResolverOptions<S>): Promise<PersonResult<S>> {
    const resolver = new IMDBPersonDetailsResolver(personUrl);
    const person = await resolver.getDetails(options);
    if (!person) {
        throw new MovierError("NOT_FOUND", `IMDb person ${resolver.sourceId} was not found`);
    }
    return person;
}

export function getPersonDetailsByFoundedPersonDetails<
    const S extends PersonSelection | undefined = undefined,
>(
    foundedPersonDetails: IFoundedPersonDetails,
    options?: IPersonDetailsResolverOptions<S>
): Promise<PersonResult<S>> {
    return getPersonDetailsByUrl(foundedPersonDetails.url, options);
}

export async function getPersonDetailsByName<
    const S extends PersonSelection | undefined = undefined,
>(
    personName: string,
    options: SearchPersonByNameOptions & IPersonDetailsResolverOptions<S> = {}
): Promise<PersonResult<S>> {
    const [match] = await searchPersonByName(personName, { ...options, limit: 1 });
    if (!match) {
        throw new MovierError("NOT_FOUND", `No person matched '${personName}'`);
    }
    return getPersonDetailsByFoundedPersonDetails(match, {
        select: options.select,
        signal: options.signal,
        timeoutMs: options.timeoutMs,
    });
}

export async function getPersonDetailsByIMDBId<
    const S extends PersonSelection | undefined = undefined,
>(personId: string, options?: IPersonDetailsResolverOptions<S>): Promise<PersonResult<S>> {
    return await getPersonDetailsByUrl(
        convertIMDBTitleIdToUrl(personId, IMDBPathType.Name),
        options
    );
}
