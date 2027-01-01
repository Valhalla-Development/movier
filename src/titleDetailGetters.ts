import type {
    IFoundedTitleDetails,
    ITitleDetailsResolverOptions,
    TitleResult,
    TitleSelection,
} from "./interfaces";
import { MovierError } from "./MovierError";
import { IMDBTitleDetailsResolver } from "./resolvers/IMDBTitleDetailsResolver";
import type { SearchTitleByNameOptions } from "./titleSearcher";
import { searchTitleByName } from "./titleSearcher";
import { convertIMDBTitleIdToUrl } from "./utils/convertIMDBTitleIdToUrl";
import { normalizeIMDBUrl } from "./utils/imdb";

export async function getTitleDetailsByUrl<const S extends TitleSelection | undefined = undefined>(
    titleUrl: string,
    opts?: ITitleDetailsResolverOptions<S>
): Promise<TitleResult<S>> {
    const url = normalizeIMDBUrl(titleUrl, "tt");
    return await new IMDBTitleDetailsResolver(url).getDetails(opts);
}

export function getTitleDetailsByFoundedTitleDetails<
    const S extends TitleSelection | undefined = undefined,
>(
    foundedTitleDetails: IFoundedTitleDetails,
    opts?: ITitleDetailsResolverOptions<S>
): Promise<TitleResult<S>> {
    return getTitleDetailsByUrl(foundedTitleDetails.url, opts);
}

export async function getTitleDetailsByName<const S extends TitleSelection | undefined = undefined>(
    titleName: string,
    search: SearchTitleByNameOptions = {},
    opts?: ITitleDetailsResolverOptions<S>
): Promise<TitleResult<S>> {
    const [match] = await searchTitleByName(titleName, {
        ...search,
        limit: 1,
        signal: search.signal ?? opts?.signal,
        timeoutMs: search.timeoutMs ?? opts?.timeoutMs,
        ...(search.tmdbReadAccessToken || search.tmdbApiKey
            ? {}
            : { tmdbApiKey: opts?.tmdbApiKey, tmdbReadAccessToken: opts?.tmdbReadAccessToken }),
    });
    if (!match) {
        throw new MovierError("NOT_FOUND", `No title matched '${titleName}'`);
    }
    return getTitleDetailsByFoundedTitleDetails(match, {
        ...opts,
        signal: opts?.signal ?? search.signal,
        timeoutMs: opts?.timeoutMs ?? search.timeoutMs,
        ...(opts?.tmdbReadAccessToken !== undefined || opts?.tmdbApiKey !== undefined
            ? {}
            : { tmdbApiKey: search.tmdbApiKey, tmdbReadAccessToken: search.tmdbReadAccessToken }),
    });
}

export async function getTitleDetailsByIMDBId<
    const S extends TitleSelection | undefined = undefined,
>(titleId: string, opts?: ITitleDetailsResolverOptions<S>): Promise<TitleResult<S>> {
    return await getTitleDetailsByUrl(convertIMDBTitleIdToUrl(titleId), opts);
}
