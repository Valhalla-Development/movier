import type {
    Character,
    FluffyTitle,
    PersonApiDetailsInterface,
    PrimaryImage,
    YearRange,
} from "../externalInterfaces/IMDBPersonApiDetailsInterface";
import type { PersonDetailsNextData } from "../externalInterfaces/IMDBPersonNextDataInterface";
import {
    buildPersonQuery,
    personDetailsQuery,
    selectedPersonFields,
} from "../gql/personDetailsQuery";
import type {
    IFilmographyItem,
    IImageDetails,
    IKnownForItem,
    IPerson,
    IPersonalDetailItem,
    IPersonDetailsResolver,
    IPersonDetailsResolverOptions,
    IRequestOptions,
    ISourceDetails,
    PersonResult,
    PersonSelection,
} from "../interfaces";
import { IMDBPathType, ImageType, Language, Source } from "../literals";
import { MovierError } from "../MovierError";
import { getRequest, graphqlRequest } from "../requestClient";
import { convertIMDBPathToIMDBUrl } from "../utils/convertIMDBPathToIMDBUrl";
import { convertIMDBTitleIdToUrl } from "../utils/convertIMDBTitleIdToUrl";
import { extractIMDBIdFromUrl } from "../utils/extractIMDBIdFromUrl";
import { extractNextDataFromHTML } from "../utils/extractNextDataFromHTML";
import { formatHTMLText } from "../utils/formatHTMLText";
import { getIMDBFullSizeImageFromThumbnailUrl } from "../utils/getIMDBFullSizeImageFromThumbnailUrl";
import type { HtmlNode } from "../utils/html";
import { attr, elements, parseHTML, textContent } from "../utils/html";
import { getDate, getTitleType, isIMDBId, normalizeIMDBUrl, rows, text } from "../utils/imdb";

import { pickFields } from "../utils/selection";

function titleSource(sourceId: string): ISourceDetails {
    return {
        sourceId,
        sourceType: Source.IMDB,
        sourceUrl: convertIMDBTitleIdToUrl(sourceId, IMDBPathType.Title),
    };
}

function creditYears(episodes?: YearRange | null, release?: YearRange | null) {
    const startYear = episodes?.year ?? release?.year ?? 0;
    // A guest appearance can cover only a single year of a long-running series.
    const endYear = episodes?.year ? episodes.endYear : release?.endYear;
    return { startYear, endYear: endYear ?? startYear };
}

function roleNames(characters?: (Character | null)[]): string[] {
    return rows(characters)
        .map((character) => text(character?.name))
        .filter(Boolean);
}

function imageDetails(image: PrimaryImage | null | undefined, type: ImageType): IImageDetails {
    return {
        isThumbnail: false,
        sourceType: Source.IMDB,
        title: image?.caption?.plainText ?? "",
        type,
        url: image?.url ?? "",
        ...(image?.width &&
            image.height && {
                size: { width: image.width, height: image.height },
            }),
        thumbnails: [],
    };
}

type CreditTitle = Pick<
    FluffyTitle,
    "id" | "titleText" | "originalTitleText" | "releaseYear" | "primaryImage"
>;

function addKnownFor(
    items: Map<string, IKnownForItem>,
    title: CreditTitle | null | undefined,
    role: string,
    years?: YearRange | null
) {
    if (!title) {
        return;
    }
    const { id } = title;
    const name = text(title.titleText?.text) || text(title.originalTitleText?.text);
    if (!(name && isIMDBId(id, "tt")) || items.has(id)) {
        return;
    }
    items.set(id, {
        name,
        role,
        ...creditYears(years, title.releaseYear),
        posterImage: imageDetails(title.primaryImage, ImageType.Poster),
        source: titleSource(id),
    });
}

export class IMDBPersonDetailsResolver implements IPersonDetailsResolver {
    private readonly url: string;
    private mainPage?: HtmlNode;
    private mediaIndexPage?: HtmlNode;
    private mainPageNextData?: PersonDetailsNextData;
    private mediaIndexNextData?: MediaIndexNextData;
    private personApiDetails?: PersonApiDetailsInterface;

    constructor(url: string) {
        this.url = normalizeIMDBUrl(url, "nm");
    }

    readonly detailsLang = Language.English;

    get mainSource() {
        return this.mainSourceDetails;
    }

    async getDetails<const S extends PersonSelection | undefined = undefined>(
        options?: IPersonDetailsResolverOptions<S>
    ): Promise<PersonResult<S> | undefined> {
        const request = { signal: options?.signal, timeoutMs: options?.timeoutMs };
        request.signal?.throwIfAborted();
        const keys = selectedPersonFields(options?.select);
        const query = options?.select === undefined ? personDetailsQuery : buildPersonQuery(keys);
        if (query && !(await this.loadProfile(keys, query, request))) {
            return;
        }
        return pickFields<IPerson>(this, keys) as PersonResult<S>;
    }

    private async loadProfile(keys: (keyof IPerson)[], query: string, options: IRequestOptions) {
        this.mainPage = undefined;
        this.mainPageNextData = undefined;
        this.mediaIndexPage = undefined;
        this.mediaIndexNextData = undefined;
        // Fetch the curated list alongside credits. Simple lookups need the main page
        // only when the API is unavailable or its profile data is incomplete.
        const needsPage = keys.includes("knownFor") || keys.includes("personalDetails");
        const [page, api] = await Promise.allSettled([
            needsPage ? this.getMainPageHTMLData(options) : undefined,
            this.getPersonDetailsFromApi(options, query),
            keys.includes("allImages") ? this.getMediaIndexPageHTMLData(options) : undefined,
        ]);
        options.signal?.throwIfAborted();
        const returnedId = this.personApiDetails?.name?.id;
        if (this.personApiDetails?.name && returnedId !== this.sourceId) {
            throw new MovierError("INVALID_RESPONSE", "IMDb person identity mismatch");
        }
        if (!needsPage && this.needsPageFallback(keys)) {
            await this.getMainPageHTMLData(options).catch(() => undefined);
            options.signal?.throwIfAborted();
        }
        this.validatePageIdentity();
        if (!this.name) {
            if (api.status === "rejected") {
                throw api.reason;
            }
            if (this.personApiDetails?.name === null) {
                return false;
            }
            if (page.status === "rejected") {
                throw page.reason;
            }
            throw new MovierError("INVALID_RESPONSE", "IMDb returned a person without a name");
        }
        return true;
    }

    private validatePageIdentity() {
        const identities = [
            this.page?.nmconst,
            this.page?.aboveTheFold?.id,
            this.page?.mainColumnData?.id,
            this.mediaIndexNextData?.props?.pageProps?.contentData?.data?.name?.id,
        ];
        if (identities.some((id) => id !== undefined && id !== this.sourceId)) {
            throw new MovierError("INVALID_RESPONSE", "IMDb page identity mismatch");
        }
    }

    private needsPageFallback(keys: (keyof IPerson)[]) {
        return (
            !this.name ||
            keys.some((key) => {
                switch (key) {
                    case "birthDate":
                    case "birthPlace":
                    case "deathDate":
                    case "deathPlace":
                    case "profileImage":
                        return !this[key];
                    case "miniBio":
                    case "allImages":
                        return !this[key].length;
                    default:
                        return false;
                }
            })
        );
    }

    async getMainPageHTMLData(options?: IRequestOptions) {
        this.mainPage = undefined;
        this.mainPageNextData = undefined;
        const response = await getRequest(this.url, undefined, options);
        this.mainPage = parseHTML(response.data);
        this.mainPageNextData = extractNextDataFromHTML<PersonDetailsNextData>(this.mainPage);
    }

    async getMediaIndexPageHTMLData(options?: IRequestOptions) {
        this.mediaIndexPage = undefined;
        this.mediaIndexNextData = undefined;
        const url = this.addToPathOfUrl(this.url, "/mediaindex");
        const response = await getRequest(url, undefined, options);
        this.mediaIndexPage = parseHTML(response.data);
        this.mediaIndexNextData = extractNextDataFromHTML<MediaIndexNextData>(this.mediaIndexPage);
    }

    async getPersonDetailsFromApi(options?: IRequestOptions, query = personDetailsQuery) {
        this.personApiDetails = undefined;
        this.personApiDetails = await graphqlRequest<PersonApiDetailsInterface>(
            query,
            { id: this.sourceId },
            options
        );
    }

    // biome-ignore lint/style/useThisInClassMethods: Keep this public helper callable on resolver instances.
    addToPathOfUrl(
        originalPath: string,
        joinPath: string,
        query: { [key: string]: string } = {}
    ): string {
        const urlInstance = new URL(originalPath);
        urlInstance.pathname = urlInstance.pathname.replace(/\/$/u, "") + joinPath;
        for (const key of Object.keys(query)) {
            urlInstance.searchParams.set(key, query[key]);
        }
        return urlInstance.href;
    }

    generateReturnDetailsData(): IPerson {
        return {
            detailsLang: Language.English,
            mainSource: this.mainSourceDetails,
            name: this.name,
            miniBio: this.miniBio,
            knownFor: this.knownFor,
            filmography: this.filmography,
            profileImage: this.profileImage,
            allImages: this.allImages,
            personalDetails: this.personalDetails,
            birthDate: this.birthDate,
            birthPlace: this.birthPlace,
            deathDate: this.deathDate,
            deathPlace: this.deathPlace,
        };
    }

    private get page() {
        return this.mainPageNextData?.props?.pageProps;
    }

    get mainSourceDetails(): ISourceDetails {
        return { sourceId: this.sourceId, sourceType: Source.IMDB, sourceUrl: this.url };
    }

    get sourceId(): string {
        return extractIMDBIdFromUrl(this.url, "nm");
    }

    get name(): string {
        return formatHTMLText(
            text(this.personApiDetails?.name?.nameText?.text) ||
                text(this.page?.aboveTheFold?.nameText?.text) ||
                text(this.page?.mainColumnData?.nameText?.text)
        );
    }

    get miniBio(): string[] {
        const bio =
            text(this.personApiDetails?.name?.bio?.text?.plainText) ||
            text(this.page?.aboveTheFold?.bio?.text?.plainText);
        return bio
            .split(/\r?\n/u)
            .map((line) => line.trim())
            .filter(Boolean);
    }

    get knownFor(): IKnownForItem[] {
        const items = new Map<string, IKnownForItem>();
        // The curated list is independent of the order of the full filmography.
        for (const edge of rows(this.page?.mainColumnData?.knownFor?.edges)) {
            const node = edge?.node;
            const role =
                roleNames(node?.summary?.principalCharacters)[0] ||
                roleNames(node?.credit?.characters)[0] ||
                text(node?.summary?.principalCategory?.text).toLowerCase() ||
                text(node?.credit?.category?.text).toLowerCase();
            addKnownFor(
                items,
                node?.title,
                role,
                node?.summary?.yearRange ?? node?.credit?.episodeCredits?.yearRange
            );
        }
        if (items.size) {
            return [...items.values()];
        }

        const cards = this.knownForFromHTML();
        if (cards.length) {
            return cards;
        }

        for (const edge of rows(this.personApiDetails?.name?.credits?.edges)) {
            const credit = edge?.node;
            const role =
                roleNames(credit?.characters)[0] || text(credit?.category?.text).toLowerCase();
            addKnownFor(items, credit?.title, role, credit?.episodeCredits?.yearRange);
            if (items.size === 4) {
                break;
            }
        }
        return [...items.values()];
    }

    private knownForFromHTML(): IKnownForItem[] {
        const container = elements(this.mainPage).find(
            (el) => attr(el, "data-testid") === "nm_flmg_kwn_for"
        );
        const items = new Map<string, IKnownForItem>();
        for (const card of elements(container, undefined, "ipc-list-card--span")) {
            const [link] = elements(card, "a", "ipc-lockup-overlay");
            const href = convertIMDBPathToIMDBUrl(attr(link, "href"));
            const id = extractIMDBIdFromUrl(href, "tt");
            const name = formatHTMLText(
                textContent(elements(card, undefined, "ipc-primary-image-list-card__title")[0])
            );
            if (!(name && isIMDBId(id, "tt")) || items.has(id)) {
                continue;
            }
            const info = (part: string) => {
                const [block] = elements(
                    card,
                    undefined,
                    `ipc-primary-image-list-card__content-${part}`
                );
                return formatHTMLText(
                    textContent(
                        elements(block, undefined, "ipc-primary-image-list-card__secondary-text")[0]
                    )
                );
            };
            const years = info("bottom").match(
                /\b(?<start>\d{4})(?:\s*[-–]\s*(?<end>\d{4}))?/u
            )?.groups;
            const startYear = Number(years?.start ?? 0);
            items.set(id, {
                name,
                role: info("mid-bottom"),
                startYear,
                endYear: Number(years?.end ?? startYear),
                posterImage: IMDBPersonDetailsResolver.imageFromElement(
                    elements(card, "img")[0],
                    ImageType.Poster
                ),
                source: titleSource(id),
            });
        }
        return [...items.values()];
    }

    private static imageFromElement(element: HtmlNode | undefined, type: ImageType): IImageDetails {
        const url = attr(element, "src") || attr(element, "data-src") || "";
        const title = attr(element, "alt") ?? "";
        const image = imageDetails(
            { url: getIMDBFullSizeImageFromThumbnailUrl(url), caption: { plainText: title } },
            type
        );
        if (image.url) {
            image.thumbnails = [
                {
                    isThumbnail: true,
                    sourceType: Source.IMDB,
                    title,
                    type,
                    url,
                    size: {
                        width: Number(attr(element, "width")) || 0,
                        height: Number(attr(element, "height")) || 0,
                    },
                },
            ];
        }
        return image;
    }

    get filmography(): IFilmographyItem[] {
        const items: IFilmographyItem[] = [];
        for (const edge of rows(this.personApiDetails?.name?.credits?.edges)) {
            const credit = edge?.node;
            const title = credit?.title;
            const name = text(title?.originalTitleText?.text) || text(title?.titleText?.text);
            if (!(name && isIMDBId(title?.id, "tt"))) {
                continue;
            }
            items.push({
                category: text(credit?.category?.text).toLowerCase(),
                ...creditYears(credit?.episodeCredits?.yearRange, title.releaseYear),
                name,
                productionStatus: title.productionStatus?.currentProductionStage?.id ?? "",
                roles: roleNames(credit?.characters),
                source: titleSource(title.id),
                type: getTitleType(title.titleType?.id),
            });
        }
        return items;
    }

    get profileImage(): IImageDetails | undefined {
        const image = [
            this.personApiDetails?.name?.primaryImage,
            this.page?.aboveTheFold?.primaryImage,
            this.page?.mainColumnData?.primaryImage,
        ].find((candidate) => candidate?.url);
        return image ? imageDetails(image, ImageType.ProfileImage) : undefined;
    }

    get allImages(): IImageDetails[] {
        const edges =
            this.mediaIndexNextData?.props?.pageProps?.contentData?.data?.name?.all_images?.edges;
        const images = new Map<string, IImageDetails>();
        for (const edge of rows(edges)) {
            const node = edge?.node;
            if (!node?.url || images.has(node.url)) {
                continue;
            }
            const image = imageDetails(node, ImageType.Other);
            image.thumbnails = [{ ...image, isThumbnail: true, thumbnails: undefined }];
            images.set(node.url, image);
        }
        if (!images.size) {
            for (const wrapper of elements(this.mediaIndexPage, undefined, "image-item-wrapper")) {
                const [element] = elements(wrapper, "img", "ipc-image");
                const image = IMDBPersonDetailsResolver.imageFromElement(element, ImageType.Other);
                if (image.url) {
                    images.set(image.url, image);
                }
            }
        }
        if (!images.size) {
            for (const edge of rows(this.page?.mainColumnData?.images?.edges)) {
                const image = edge?.node;
                if (image?.url) {
                    images.set(image.url, imageDetails(image, ImageType.Other));
                }
            }
        }
        return [...images.values()];
    }

    get personalDetails(): IPersonalDetailItem[] {
        const person = this.personApiDetails?.name;
        const mainColumn = this.page?.mainColumnData;
        const height =
            person?.height?.measurement?.value ??
            mainColumn?.height?.displayableProperty?.value?.plainText;
        const nickNames = rows(person?.nickNames)
            .map((item) => text(item?.text))
            .filter(Boolean);
        if (!nickNames.length) {
            for (const item of rows(mainColumn?.nickNames)) {
                const nickname = text(item?.displayableProperty?.value?.plainText);
                if (nickname) {
                    nickNames.push(nickname);
                }
            }
        }
        const fields = {
            age: text(person?.age?.text),
            deathCause: text(person?.deathCause?.text),
            height: String(height ?? ""),
            nickNames: nickNames.join(","),
        };
        return Object.entries(fields).flatMap(([title, details]) =>
            details ? [{ title, details, relatedSources: [] }] : []
        );
    }

    get birthDate(): Date | undefined {
        return (
            getDate(this.personApiDetails?.name?.birthDate?.dateComponents) ??
            getDate(this.page?.mainColumnData?.birthDate?.dateComponents) ??
            getDate(this.page?.aboveTheFold?.birthDate?.dateComponents)
        );
    }

    get birthPlace(): string | undefined {
        return (
            formatHTMLText(
                text(this.personApiDetails?.name?.birthLocation?.text) ||
                    text(this.page?.mainColumnData?.birthLocation?.text)
            ) || undefined
        );
    }

    get deathDate(): Date | undefined {
        return (
            getDate(this.personApiDetails?.name?.deathDate?.dateComponents) ??
            getDate(this.page?.mainColumnData?.deathDate?.dateComponents) ??
            getDate(this.page?.aboveTheFold?.deathDate?.dateComponents)
        );
    }

    get deathPlace(): string | undefined {
        return (
            formatHTMLText(
                text(this.personApiDetails?.name?.deathLocation?.text) ||
                    text(this.page?.mainColumnData?.deathLocation?.text)
            ) || undefined
        );
    }
}

interface MediaIndexNextData {
    props?: {
        pageProps?: {
            contentData?: {
                data?: {
                    name?: {
                        id?: string;
                        all_images?: {
                            edges?: ({ node?: PrimaryImage | null } | null)[];
                        };
                    };
                };
            };
        };
    };
}
