import { IMDB_TITLE_SEARCH_URL } from "../constants";
import type { IFoundedPersonDetails, IPersonSearchResolver } from "../interfaces";
import type { SearchPersonByNameOptions } from "../personSearcher";
import { getRequest } from "../requestClient";
import { extractNextDataFromHTML } from "../utils/extractNextDataFromHTML";
import type { HtmlNode } from "../utils/html";
import { elements, parseHTML } from "../utils/html";
import { isIMDBId } from "../utils/imdb";
import { imdbSearchMatch, readIMDBSearchRow } from "../utils/imdbSearch";
import { searchText } from "../utils/searchQuery";

export class IMDBPersonSearchResolver implements IPersonSearchResolver {
    private readonly queryName: string;
    private readonly options: SearchPersonByNameOptions;
    searchPageHTMLData = "";
    private page?: HtmlNode;
    private searchPageNextData?: PersonSearchNextData;

    constructor(queryName: string, options: SearchPersonByNameOptions = {}) {
        this.queryName = searchText(queryName);
        this.options = { ...options };
    }

    async getResult(): Promise<IFoundedPersonDetails[]> {
        await this.loadSearchPageHTMLData();
        const query = this.queryName.toLowerCase();
        return this.originalResultList
            .filter((person) => !this.options.exactMatch || person.name.toLowerCase() === query)
            .sort((a, b) => b.matchScore - a.matchScore)
            .slice(0, this.options.limit ?? 25);
    }

    async loadSearchPageHTMLData() {
        const { exactMatch = false, signal, timeoutMs } = this.options;
        const { data } = await getRequest(
            IMDB_TITLE_SEARCH_URL,
            { q: this.queryName, exact: exactMatch, s: "nm" },
            { signal, timeoutMs }
        );
        this.searchPageHTMLData = data;
        this.page = parseHTML(data);
        this.searchPageNextData = extractNextDataFromHTML<PersonSearchNextData>(this.page);
    }

    get originalResultList(): IFoundedPersonDetails[] {
        const structured = this.originalResultListFromNextData;
        if (structured.length) {
            return structured;
        }
        const modern = this.originalResultListType1;
        return modern.length ? modern : this.originalResultListType2;
    }

    get originalResultListFromNextData(): IFoundedPersonDetails[] {
        const results = this.searchPageNextData?.props?.pageProps?.nameResults?.results;
        if (!Array.isArray(results)) {
            return [];
        }
        const people: IFoundedPersonDetails[] = [];
        for (const [index, result] of results.entries()) {
            const item = result?.listItem;
            if (!item) {
                continue;
            }
            const id = isIMDBId(item.nameId, "nm") ? item.nameId : result.index;
            const match = imdbSearchMatch("nm", id, item.nameText, item.primaryImage?.url);
            if (match) {
                people.push({ ...match, matchScore: Math.max(1, 20 - index) });
            }
        }
        return people.slice(0, 25);
    }

    get originalResultListType1(): IFoundedPersonDetails[] {
        return IMDBPersonSearchResolver.parseRows(
            elements(this.page, undefined, "find-name-result"),
            false
        );
    }

    get originalResultListType2(): IFoundedPersonDetails[] {
        return IMDBPersonSearchResolver.parseRows(elements(this.page, "tr", "findResult"), true);
    }

    private static parseRows(rows: HtmlNode[], legacy: boolean) {
        const people: IFoundedPersonDetails[] = [];
        for (const [index, row] of rows.entries()) {
            const result = readIMDBSearchRow(row, "nm", legacy);
            if (result) {
                people.push({ ...result.match, matchScore: Math.max(1, 20 - index) });
            }
        }
        return people.slice(0, 25);
    }
}

interface PersonSearchNextData {
    props?: {
        pageProps?: {
            nameResults?: {
                results?: (PersonSearchNextDataResult | null)[];
            };
        };
    };
}

interface PersonSearchNextDataResult {
    index?: string;
    listItem?: {
        nameId?: string;
        nameText?: string;
        primaryImage?: {
            url?: string;
        };
    };
}
