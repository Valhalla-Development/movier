import { camelCase } from "change-case";
import type {
    IMDBConnection,
    IMDBTitleApiRawData,
} from "../externalInterfaces/IMDBTitleApiRawData";
import { buildTitleQuery, selectedFields, titleDetailsQuery } from "../gql/titleDetailsQuery";
import type {
    IAwardDetails,
    IAwardsSummaryDetails,
    IBoxOfficeDetails,
    ICastDetails,
    IDatesDetails,
    IEpisodeDetails,
    IImageDetails,
    IPersonDetails,
    IProductionCompanyDetails,
    IRateDetails,
    IReleaseDateDetails,
    IRequestOptions,
    IRuntimeDetails,
    ISourceDetails,
    ITitle,
    ITitleDetailsResolver,
    ITitleDetailsResolverOptions,
    ITitleGoofItem,
    ITitleQuoteItem,
    ITrailerDetails,
    TitleResult,
    TitleSelection,
} from "../interfaces";
import { AwardOutcome, Genre, IMDBPathType, Language, Source, TitleMainType } from "../literals";
import { MovierError } from "../MovierError";
import { graphqlRequest, tmdbGetRequest } from "../requestClient";
import { convertIMDBTitleIdToUrl } from "../utils/convertIMDBTitleIdToUrl";
import { extractIMDBIdFromUrl } from "../utils/extractIMDBIdFromUrl";
import { getDate, getTitleType, isIMDBId, rows, text } from "../utils/imdb";
import { pickFields } from "../utils/selection";
import { tmdbCredential } from "../utils/tmdbAuth";

function transient(error: MovierError) {
    return (
        error.code === "TIMEOUT" ||
        error.code === "NETWORK_ERROR" ||
        error.status === 429 ||
        (error.status ?? 0) >= 500
    );
}

function nodes<T>(connection?: IMDBConnection<T> | null): T[] {
    const result: T[] = [];
    if (Array.isArray(connection?.edges)) {
        for (const edge of connection.edges) {
            if (edge?.node) {
                result.push(edge.node);
            }
        }
    }
    return result;
}

// A release can be announced with only a year or a month. Use the start of the known period.
function getReleaseDate(value: IMDBTitleApiRawData["releaseDate"], fallbackYear?: number) {
    return getDate({
        year: value?.year ?? fallbackYear,
        month: value?.month ?? 1,
        day: value?.day ?? 1,
    });
}

function episodeNumber(label?: string) {
    if (!(label && /^\d+$/u.test(label))) {
        return;
    }
    const value = Number(label);
    return Number.isSafeInteger(value) ? value : undefined;
}

function getWeekendDate(value?: string) {
    if (value && /^\d{4}-\d{2}-\d{2}$/u.test(value)) {
        const [year, month, day] = value.split("-").map(Number);
        return getDate({ year, month, day });
    }
}

export class IMDBTitleDetailsResolver implements ITitleDetailsResolver {
    private readonly url: string;
    private titleApiRawData!: IMDBTitleApiRawData;

    constructor(url: string) {
        this.url = url;
    }

    async getDetails<const S extends TitleSelection | undefined = undefined>(
        opts?: ITitleDetailsResolverOptions<S>
    ): Promise<TitleResult<S>> {
        const options = { signal: opts?.signal, timeoutMs: opts?.timeoutMs };
        options.signal?.throwIfAborted();
        const { titleId } = this;
        const keys = selectedFields(opts?.select);
        const query = opts?.select === undefined ? titleDetailsQuery : buildTitleQuery(keys);
        if (query) {
            this.titleApiRawData = await IMDBTitleDetailsResolver.fetchTitle(
                titleId,
                query,
                options
            );
        }
        // Copy the current response before waiting for trailers. A concurrent lookup
        // on this resolver may request a different set of provider fields.
        const result: Partial<ITitle> = pickFields<Omit<ITitle, "trailers">>(
            this,
            keys.filter((key) => key !== "trailers")
        );
        if (keys.includes("trailers")) {
            try {
                result.trailers = await this.getTrailersFromTMDB(
                    tmdbCredential(opts ?? {}),
                    options
                );
            } catch (error) {
                options.signal?.throwIfAborted();
                if (!(query && error instanceof MovierError && transient(error))) {
                    throw error;
                }
                opts?.onTrailerError?.(error);
                result.trailers = [];
            }
            options.signal?.throwIfAborted();
        }
        return result as TitleResult<S>;
    }

    readonly detailsLang = Language.English;

    get allSources(): ISourceDetails[] {
        return [this.mainSource];
    }

    get plot(): string {
        return this.titleApiRawData.plot?.plotText?.plainText ?? "";
    }

    async getTitleRawDetails(options?: IRequestOptions) {
        this.titleApiRawData = await IMDBTitleDetailsResolver.fetchTitle(
            this.titleId,
            titleDetailsQuery,
            options
        );
    }

    private get titleId() {
        const titleId = extractIMDBIdFromUrl(this.url, "tt");
        if (!isIMDBId(titleId, "tt")) {
            throw new TypeError("Invalid IMDb title ID");
        }
        return titleId;
    }

    private static async fetchTitle(titleId: string, query: string, options?: IRequestOptions) {
        const rawData = await graphqlRequest<{ title?: IMDBTitleApiRawData | null } | null>(
            query,
            { titleId },
            options
        );
        const title = rawData?.title;
        if (title && title.id !== titleId) {
            throw new MovierError("INVALID_RESPONSE", "IMDb title identity mismatch");
        }
        if (title === null) {
            throw new MovierError("NOT_FOUND", `IMDb title ${titleId} was not found`);
        }
        if (
            title &&
            (isIMDBId(title.id, "tt") ||
                text(title.titleText?.text) ||
                text(title.originalTitleText?.text))
        ) {
            return title;
        }
        throw new MovierError("INVALID_RESPONSE", "IMDb returned an invalid title");
    }

    private async getTrailersFromTMDB(
        token: ReturnType<typeof tmdbCredential>,
        options?: IRequestOptions
    ): Promise<ITrailerDetails[]> {
        if (!token) {
            return [];
        }
        const imdbId = this.mainSource.sourceId;
        const matches = await tmdbGetRequest<TMDBFindByImdbResponse>(
            `/find/${imdbId}`,
            token,
            { external_source: "imdb_id" },
            options
        );
        if (![matches.movie_results, matches.tv_results].some(Array.isArray)) {
            throw new MovierError("INVALID_RESPONSE", "TMDB returned invalid trailer matches");
        }
        const movieId = getFirstId(matches.movie_results);
        const matchedId = movieId ?? getFirstId(matches.tv_results);
        if (!matchedId) {
            return [];
        }
        const matchedType = movieId ? "movie" : "tv";
        const videos = await tmdbGetRequest<TMDBVideosResponse>(
            `/${matchedType}/${matchedId}/videos`,
            token,
            undefined,
            options
        );
        if (!Array.isArray(videos.results)) {
            throw new MovierError("INVALID_RESPONSE", "TMDB returned invalid video data");
        }
        const youtubeVideos = videos.results.filter(
            (video): video is TMDBVideo & { key: string } =>
                video?.site === "YouTube" &&
                typeof video.key === "string" &&
                /^[A-Za-z0-9_-]+$/u.test(video.key)
        );
        const trailersOnly = youtubeVideos.filter((video) => video.type === "Trailer");
        const trailerCandidates = trailersOnly.length
            ? trailersOnly
            : youtubeVideos.filter((video) => video.type === "Teaser");
        // Match TMDB website order (API returns reverse of site)
        return trailerCandidates.reverse().map((video) => ({
            id: video.id,
            name: video.name,
            description: video.name,
            contentType: video.type,
            sourceUrl: `https://www.youtube.com/watch?v=${video.key}`,
            thumbnailUrl: `https://img.youtube.com/vi/${video.key}/hqdefault.jpg`,
        }));
    }

    // biome-ignore lint/style/useThisInClassMethods: Keep this public helper callable on resolver instances.
    extractSourceFromId(id: string): ISourceDetails {
        const idType = isIMDBId(id, "tt") ? IMDBPathType.Title : IMDBPathType.Name;
        const validId = idType === IMDBPathType.Title || isIMDBId(id, "nm") ? id : "";
        return {
            sourceId: validId,
            sourceType: Source.IMDB,
            sourceUrl: validId ? convertIMDBTitleIdToUrl(validId, idType) : "",
        };
    }

    // biome-ignore lint/style/useThisInClassMethods: Keep this public helper callable on resolver instances.
    getEnumItemFromString<T extends string>(
        enumObject: Record<string, T>,
        value: string,
        defaultValue?: T
    ): T | undefined {
        const key = camelCase(value);
        return Object.values(enumObject).find((item) => item === key) ?? defaultValue;
    }

    get mainSource(): ISourceDetails {
        return this.extractSourceFromId(extractIMDBIdFromUrl(this.url, "tt"));
    }

    get name(): string {
        return (
            text(this.titleApiRawData.titleText?.text) ||
            text(this.titleApiRawData.originalTitleText?.text)
        );
    }

    get titleYear(): number {
        return (
            this.titleApiRawData.releaseYear?.year ?? this.titleApiRawData.releaseDate?.year ?? 0
        );
    }

    get worldWideName(): string {
        return (
            nodes(this.titleApiRawData.akas).find(
                (aka) =>
                    text(aka.text) &&
                    /^world[- ]?wide$/iu.test(aka.country?.text ?? "") &&
                    !rows(aka.attributes).some((attribute) =>
                        /(?:short|working|informal|abbreviated) title/iu.test(text(attribute?.text))
                    )
            )?.text ?? this.name
        );
    }

    get otherNames(): string[] {
        return [
            ...new Set(
                nodes(this.titleApiRawData.akas)
                    .map((aka) => text(aka.text))
                    .filter(Boolean)
            ),
        ];
    }

    get genres(): Genre[] {
        return rows(this.titleApiRawData.genres?.genres)
            .map((genre) => this.getEnumItemFromString(Genre, text(genre?.text)))
            .filter((genre) => genre !== undefined);
    }

    private getCrew(credits: IMDBTitleApiRawData["directors"]): IPersonDetails[] {
        return nodes(credits).map((credit) => ({
            name: credit.name?.nameText?.text ?? "",
            source: this.extractSourceFromId(credit.name?.id ?? ""),
            extraInfo: credit.category?.text ?? "",
        }));
    }

    get directors(): IPersonDetails[] {
        return this.getCrew(this.titleApiRawData.directors);
    }

    get writers(): IPersonDetails[] {
        return this.getCrew(this.titleApiRawData.writers);
    }

    get producers(): IPersonDetails[] {
        return this.getCrew(this.titleApiRawData.producers);
    }

    get mainRate(): IRateDetails {
        return {
            rate: this.titleApiRawData.ratingsSummary?.aggregateRating ?? 0,
            rateSource: Source.IMDB,
            votesCount: this.titleApiRawData.ratingsSummary?.voteCount ?? 0,
        };
    }

    get casts(): ICastDetails[] {
        return nodes(this.titleApiRawData.casts).map((cast) => {
            const { name, episodeCredits } = cast;
            const startYear = Math.max(episodeCredits?.yearRange?.year ?? 0, this.titleYear);
            const endYear = Math.max(episodeCredits?.yearRange?.endYear ?? 0, startYear);
            return {
                name: name?.nameText?.text ?? "",
                roles: rows(cast.characters)
                    .filter((character) => character !== null)
                    .map((character) => ({ name: character.name ?? "" })),
                ...(episodeCredits && {
                    episodeCredits: {
                        endYear,
                        startYear,
                        totalEpisodes: episodeCredits.total ?? 0,
                    },
                }),
                extraInfo: cast.category?.text ?? "",
                otherNames: nodes(name?.akas)
                    .map((aka) => text(aka.text))
                    .filter(Boolean),
                source: this.extractSourceFromId(name?.id ?? ""),
                ...(name?.primaryImage?.url && { thumbnailImageUrl: name.primaryImage.url }),
            };
        });
    }

    get dates(): IDatesDetails {
        const { releaseDate, releaseYear } = this.titleApiRawData;
        return {
            startCountry: releaseDate?.country?.text ?? "",
            // Keep the required Date shape without reporting a made-up year for unknown dates.
            startDate: getReleaseDate(releaseDate, releaseYear?.year) ?? new Date(Number.NaN),
            titleYear: this.titleYear,
            endYear: releaseYear?.endYear ?? undefined,
            isEnded: this.mainType === TitleMainType.Series && !!releaseYear?.endYear,
            startYear: this.titleYear,
        };
    }

    get episode(): IEpisodeDetails | undefined {
        const parent = this.titleApiRawData.series?.series;
        if (!isIMDBId(parent?.id, "tt")) {
            return undefined;
        }
        const number = this.titleApiRawData.series?.displayableEpisodeNumber;
        return {
            seriesName: parent.titleText?.text ?? "",
            seriesSource: this.extractSourceFromId(parent.id),
            seasonNumber: episodeNumber(number?.displayableSeason?.text),
            episodeNumber: episodeNumber(number?.episodeNumber?.text),
        };
    }

    get boxOffice(): IBoxOfficeDetails {
        const { openingWeekendGross, productionBudget, rankedLifetimeGross, lifetimeGross } =
            this.titleApiRawData;
        return {
            budget: productionBudget?.budget?.amount ?? 0,
            budgetCurrency: productionBudget?.budget?.currency ?? undefined,
            mainCountries: {
                amount: rankedLifetimeGross?.total?.amount ?? 0,
                currency: rankedLifetimeGross?.total?.currency ?? undefined,
                // The domestic area is an aggregate without a country breakdown.
                countries: [],
            },
            opening: {
                amount: openingWeekendGross?.gross?.total?.amount ?? 0,
                currency: openingWeekendGross?.gross?.total?.currency ?? undefined,
                countries: [],
                date: getWeekendDate(openingWeekendGross?.weekendEndDate) ?? new Date(Number.NaN),
            },
            worldwide: lifetimeGross?.total?.amount ?? 0,
            worldwideCurrency: lifetimeGross?.total?.currency ?? undefined,
        };
    }

    get productionCompanies(): IProductionCompanyDetails[] {
        return nodes(this.titleApiRawData.companyCredits).map((credit) => ({
            name: credit.company?.companyText?.text ?? "",
            extraInfo: credit.category?.text,
        }));
    }

    get taglines(): string[] {
        return nodes(this.titleApiRawData.taglines)
            .map((tagline) => text(tagline.text))
            .filter(Boolean);
    }

    get runtime(): IRuntimeDetails {
        return {
            seconds: this.titleApiRawData.runtime?.seconds ?? 0,
            title: this.titleApiRawData.runtime?.displayableProperty?.value?.plainText ?? "",
        };
    }

    get awardsSummary(): IAwardsSummaryDetails {
        return {
            eventName: this.titleApiRawData.prestigiousAwardSummary?.award?.event?.text ?? "",
            awardName: this.titleApiRawData.prestigiousAwardSummary?.award?.text ?? "",
            totalNominations: this.titleApiRawData.prestigiousAwardSummary?.nominations ?? 0,
            wins: this.titleApiRawData.prestigiousAwardSummary?.wins ?? 0,
        };
    }

    get goofs(): ITitleGoofItem[] {
        return nodes(this.titleApiRawData.goofs).map((goof) => ({
            details: goof.text?.plainText ?? "",
            groupName: goof.category?.text ?? "",
            isSpoiler: goof.isSpoiler ?? false,
        }));
    }

    get quotes(): ITitleQuoteItem[] {
        return nodes(this.titleApiRawData.quotes)
            .map((quote) => {
                const lines = rows(quote.lines)
                    .filter((line) => line !== null)
                    .map((line) => ({
                        characters: rows(line.characters)
                            .filter((character) => character !== null)
                            .map((character) => ({
                                name: character.character ?? "",
                                playerName: character.name?.nameText?.text ?? "",
                                playerSource: this.extractSourceFromId(character.name?.id ?? ""),
                            })),
                        line: line.text ?? undefined,
                        stageDirection: line.stageDirection ?? undefined,
                    }))
                    .filter((line) => line.characters.length > 0);
                return { isSpoiler: quote.isSpoiler ?? false, lines };
            })
            .filter((quote) => quote.lines.length > 0);
    }

    get awards(): IAwardDetails[] {
        return nodes(this.titleApiRawData.awardNominations).map((nomination) => ({
            mainEvent: nomination.award?.event?.text ?? "",
            eventYear: nomination.award?.year ?? 0,
            subEvent: nomination.award?.eventEditionId ?? "",
            awardTitle: nomination.award?.text ?? "",
            outcome: nomination.isWinner ? AwardOutcome.Winner : AwardOutcome.Nominee,
            details: nomination.award?.category?.text ?? nomination.award?.text ?? "",
        }));
    }

    get keywords(): string[] {
        return nodes(this.titleApiRawData.keywords)
            .map((keyword) => text(keyword.text))
            .filter(Boolean);
    }

    private imageDetails(image: IMDBTitleApiRawData["primaryImage"]): IImageDetails {
        return {
            isThumbnail: false,
            sourceType: Source.IMDB,
            title: image?.caption?.plainText ?? "",
            type: image?.type ?? "",
            url: image?.url ?? "",
            names: image?.names
                ? rows(image.names)
                      .filter((person) => person !== null)
                      .map((person) => ({
                          source: this.extractSourceFromId(person.id ?? ""),
                          name: text(person.nameText?.text),
                      }))
                : undefined,
            ...(image?.width &&
                image.height && {
                    size: {
                        width: image.width,
                        height: image.height,
                    },
                }),
        };
    }

    get allImages(): IImageDetails[] {
        return [
            ...nodes(this.titleApiRawData.posterImages),
            ...nodes(this.titleApiRawData.stillFrameImages),
        ].map((image) => this.imageDetails(image));
    }

    get languages(): string[] {
        return rows(this.titleApiRawData.spokenLanguages?.spokenLanguages)
            .map((language) => text(language?.text))
            .filter(Boolean);
    }

    get mainType(): TitleMainType {
        const { titleType } = this.titleApiRawData;
        if (titleType?.isEpisode) {
            return TitleMainType.SeriesEpisode;
        }
        return titleType?.isSeries ? TitleMainType.Series : getTitleType(titleType?.id);
    }

    get posterImage(): IImageDetails {
        return { ...this.imageDetails(this.titleApiRawData.primaryImage), thumbnails: [] };
    }

    get countriesOfOrigin(): string[] {
        return rows(this.titleApiRawData.countriesOfOrigin?.countries)
            .map((country) => text(country?.text))
            .filter(Boolean);
    }

    get allReleaseDates(): IReleaseDateDetails[] {
        return nodes(this.titleApiRawData.releaseDates).flatMap((entry) => {
            const date = getReleaseDate(entry);
            return date ? [{ country: entry.country?.text ?? "", date }] : [];
        });
    }

    get ageCategoryTitle(): string {
        // biome-ignore lint/suspicious/noUnnecessaryConditions: This getter also supports access before details are loaded.
        return this.titleApiRawData?.certificate?.rating ?? "";
    }

    get allRates(): IRateDetails[] {
        const metascore = this.titleApiRawData.metacritic?.metascore;
        const rates = [this.mainRate];
        if (typeof metascore?.score === "number") {
            rates.push({
                rate: metascore.score,
                votesCount: metascore.reviewCount ?? 0,
                rateSource: Source.MetaCritics,
            });
        }
        return rates;
    }
}

function getFirstId(matches?: ({ id?: number } | null)[]) {
    if (Array.isArray(matches)) {
        return matches.find((match) => match?.id && Number.isSafeInteger(match.id) && match.id > 0)
            ?.id;
    }
}

interface TMDBFindByImdbResponse {
    movie_results?: ({ id?: number } | null)[];
    tv_results?: ({ id?: number } | null)[];
}

interface TMDBVideosResponse {
    results?: (TMDBVideo | null)[];
}

interface TMDBVideo {
    id?: string;
    key?: string;
    name?: string;
    site?: string;
    type?: string;
}
