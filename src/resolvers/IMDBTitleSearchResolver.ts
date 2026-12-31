import { IMDB_TITLE_SEARCH_URL } from "../constants";
import type { IFoundedTitleDetails, ITitleSearchResolver } from "../interfaces";
import { TitleMainType } from "../literals";
import { getRequest } from "../requestClient";
import type { SearchTitleByNameOptions } from "../titleSearcher";
import { extractNextDataFromHTML } from "../utils/extractNextDataFromHTML";
import type { HtmlNode } from "../utils/html";
import { elements, parseHTML } from "../utils/html";
import { getTitleType, isIMDBId } from "../utils/imdb";
import { imdbSearchMatch, readIMDBSearchRow } from "../utils/imdbSearch";
import { parseTitleQuery, searchText } from "../utils/searchQuery";

export class IMDBTitleSearchResolver implements ITitleSearchResolver {
    private readonly options: SearchTitleByNameOptions;
    private readonly query: ReturnType<typeof parseTitleQuery>;
    private page?: HtmlNode;
    private searchPageNextData?: TitleSearchNextData;

    constructor(queryName: string, options: SearchTitleByNameOptions = {}) {
        this.options = { ...options };
        this.query = parseTitleQuery(searchText(queryName), options.year);
    }

    async getResult(): Promise<IFoundedTitleDetails[]> {
        await this.loadSearchPageHTMLData();
        const { exactMatch, specificType, year, limit = 25 } = this.options;
        return this.originalResultList
            .filter((title) => !specificType || title.titleType === specificType)
            .filter((title) => !year || title.titleYear === year)
            .filter((title) => !exactMatch || this.matchesName(title))
            .sort((a, b) => b.matchScore - a.matchScore)
            .slice(0, limit);
    }

    async loadSearchPageHTMLData() {
        const { exactMatch = false, signal, timeoutMs } = this.options;
        const { data } = await getRequest(
            IMDB_TITLE_SEARCH_URL,
            { q: this.query.nameWithoutYear, exact: exactMatch, s: "tt", ref: "fn_tt_ex" },
            { signal, timeoutMs }
        );
        this.page = parseHTML(data);
        this.searchPageNextData = extractNextDataFromHTML<TitleSearchNextData>(this.page);
    }

    get nameWithoutYearAndRequestedYearFromQuery() {
        return { ...this.query };
    }

    get originalResultList(): IFoundedTitleDetails[] {
        const structured = this.originalResultListFromNextData;
        if (structured.length) {
            return structured;
        }
        const modern = this.originalResultListType1;
        return modern.length ? modern : this.originalResultListType2;
    }

    get originalResultListFromNextData(): IFoundedTitleDetails[] {
        const results = this.searchPageNextData?.props?.pageProps?.titleResults?.results;
        if (!Array.isArray(results)) {
            return [];
        }
        const titles: IFoundedTitleDetails[] = [];
        for (const [index, result] of results.entries()) {
            const item = result?.listItem;
            if (!item) {
                continue;
            }
            const id = isIMDBId(item.titleId, "tt") ? item.titleId : result.index;
            const original = searchText(item.originalTitleText);
            const match = imdbSearchMatch(
                "tt",
                id,
                searchText(item.titleText) || original,
                item.primaryImage?.url
            );
            if (!match) {
                continue;
            }
            const releaseYear =
                typeof item.releaseYear === "number" ? item.releaseYear : item.releaseYear?.year;
            const year = releaseYear ?? item.releaseDate?.year ?? 0;
            titles.push(
                this.scoreTitle(
                    {
                        ...match,
                        aka: original === match.name ? "" : original,
                        titleYear: Number.isInteger(year) ? year : 0,
                        titleType: getTitleType(item.titleType?.id),
                    },
                    Math.max(1, 20 - index)
                )
            );
        }
        return titles.slice(0, 25);
    }

    get originalResultListType1(): IFoundedTitleDetails[] {
        return this.parseRows(elements(this.page, undefined, "find-title-result"), false);
    }

    get originalResultListType2(): IFoundedTitleDetails[] {
        const [table] = elements(this.page, "table", "findList");
        return this.parseRows(elements(table, "tr"), true);
    }

    private parseRows(rows: HtmlNode[], legacy: boolean) {
        const titles: IFoundedTitleDetails[] = [];
        for (const [index, row] of rows.entries()) {
            const result = readIMDBSearchRow(row, "tt", legacy);
            if (!result) {
                continue;
            }
            const { match, description } = result;
            const aka = /aka\s+"(?<name>[^"]+)"/iu.exec(description)?.groups?.name ?? "";
            const [metadata] = description.split(/\baka\b/iu);
            titles.push(
                this.scoreTitle(
                    {
                        ...match,
                        aka,
                        titleYear: Number(/\d{4}/u.exec(metadata)?.[0] ?? 0),
                        titleType: titleTypeFromDescription(metadata),
                    },
                    Math.max(0, 6 - index * 2)
                )
            );
        }
        return titles.slice(0, 25);
    }

    private matchesName({ name, aka }: Pick<IFoundedTitleDetails, "name" | "aka">) {
        const query = this.query.nameWithoutYear.toLowerCase();
        return name.toLowerCase() === query || aka.toLowerCase() === query;
    }

    private scoreTitle(title: Omit<IFoundedTitleDetails, "matchScore">, base: number) {
        let matchScore = base;
        if (this.matchesName(title)) {
            matchScore += 4;
        }
        if (title.titleYear && this.query.requestedYear === title.titleYear) {
            matchScore += 4;
        }
        if (title.titleType === TitleMainType.Movie || title.titleType === TitleMainType.Series) {
            matchScore += 3;
        }
        return { ...title, matchScore };
    }
}

function titleTypeFromDescription(description: string) {
    if (/episode/iu.test(description)) {
        return TitleMainType.SeriesEpisode;
    }
    if (/series/iu.test(description)) {
        return TitleMainType.Series;
    }
    if (/tv special/iu.test(description)) {
        return TitleMainType.TVSpecial;
    }
    if (/tv short/iu.test(description)) {
        return TitleMainType.TVShort;
    }
    if (/tv movie/iu.test(description)) {
        return TitleMainType.TVMovie;
    }
    if (/video/iu.test(description)) {
        return TitleMainType.Video;
    }
    return TitleMainType.Movie;
}

interface TitleSearchNextData {
    props?: {
        pageProps?: {
            titleResults?: {
                results?: (TitleSearchNextDataResult | null)[];
            };
        };
    };
}

interface TitleSearchNextDataResult {
    index?: string;
    listItem?: {
        titleId?: string;
        titleText?: string;
        originalTitleText?: string;
        releaseYear?: number | { year?: number };
        releaseDate?: {
            year?: number;
        };
        titleType?: {
            id?: string;
        };
        primaryImage?: {
            url?: string;
        };
    };
}
