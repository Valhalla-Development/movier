import type { IFoundedTitleDetails, ITitle, ITitleDetailsResolverOptions } from "./interfaces";
import { MovierError } from "./MovierError";
import { IMDBTitleDetailsResolver } from "./resolvers/IMDBTitleDetailsResolver";
import type { SearchTitleByNameOptions } from "./titleSearcher";
import { searchTitleByName } from "./titleSearcher";
import { convertIMDBTitleIdToUrl } from "./utils/convertIMDBTitleIdToUrl";
import { normalizeIMDBUrl } from "./utils/imdb";

export async function getTitleDetailsByUrl(
    titleUrl: string,
    opts?: ITitleDetailsResolverOptions
): Promise<ITitle> {
    const url = normalizeIMDBUrl(titleUrl, "tt");
    return await new IMDBTitleDetailsResolver(url).getDetails(opts);
}

export function getTitleDetailsByFoundedTitleDetails(
    foundedTitleDetails: IFoundedTitleDetails,
    opts?: ITitleDetailsResolverOptions
): Promise<ITitle> {
    return getTitleDetailsByUrl(foundedTitleDetails.url, opts);
}

export async function getTitleDetailsByName(
    titleName: string,
    search: SearchTitleByNameOptions = {},
    opts?: ITitleDetailsResolverOptions
): Promise<ITitle> {
    const [match] = await searchTitleByName(titleName, {
        ...search,
        limit: 1,
        signal: search.signal ?? opts?.signal,
        timeoutMs: search.timeoutMs ?? opts?.timeoutMs,
        tmdbReadAccessToken: search.tmdbReadAccessToken ?? opts?.tmdbReadAccessToken,
    });
    if (!match) {
        throw new MovierError("NOT_FOUND", `No title matched '${titleName}'`);
    }
    return getTitleDetailsByFoundedTitleDetails(match, {
        ...opts,
        signal: opts?.signal ?? search.signal,
        timeoutMs: opts?.timeoutMs ?? search.timeoutMs,
        tmdbReadAccessToken: opts?.tmdbReadAccessToken ?? search.tmdbReadAccessToken,
    });
}

export async function getTitleDetailsByIMDBId(
    titleId: string,
    opts?: ITitleDetailsResolverOptions
): Promise<ITitle> {
    return await getTitleDetailsByUrl(convertIMDBTitleIdToUrl(titleId), opts);
}
