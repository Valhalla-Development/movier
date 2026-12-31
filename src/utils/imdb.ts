import { IMDB_BASE_URL } from "../constants";
import { TitleMainType } from "../literals";

// Partial page payloads can include an empty object in place of a connection's edges.
export function rows<T>(value?: T[] | null): T[] {
    return Array.isArray(value) ? value : [];
}

export function text(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

export function isIMDBId(id: unknown, prefix: "tt" | "nm"): id is string {
    return typeof id === "string" && id.startsWith(prefix) && /^(?:tt|nm)\d+$/u.test(id);
}

export function isIMDBUrl(url: URL) {
    return (
        (url.protocol === "https:" || url.protocol === "http:") &&
        ["www.imdb.com", "imdb.com", "m.imdb.com"].includes(url.hostname) &&
        !(url.port || url.username || url.password)
    );
}

// Only the ID is needed. Rebuild the destination so tracking parameters and subpages
// never affect the main page, GraphQL or media-index requests.
export function normalizeIMDBUrl(input: string, prefix: "tt" | "nm"): string {
    const url = URL.parse(input);
    const path = prefix === "tt" ? "title" : "name";
    if (url && isIMDBUrl(url)) {
        const match =
            /^\/(?:[a-z]{2}(?:-[a-zA-Z]{2})?\/)?(?<path>title|name)\/(?<id>[^/]+)(?:\/|$)/u.exec(
                url.pathname
            )?.groups;
        if (match?.path === path && isIMDBId(match.id, prefix)) {
            return `${IMDB_BASE_URL}/${path}/${match.id}/`;
        }
    }
    throw new TypeError(`Expected an IMDb /${path}/${prefix}... URL`);
}

export function getTitleType(id?: string | null): TitleMainType {
    switch (id) {
        case "series":
        case "tvSeries":
        case "tvMiniSeries":
            return TitleMainType.Series;
        case "seriesEpisode":
        case "tvEpisode":
            return TitleMainType.SeriesEpisode;
        case "tvSpecial":
            return TitleMainType.TVSpecial;
        case "tvShort":
            return TitleMainType.TVShort;
        case "tvMovie":
            return TitleMainType.TVMovie;
        case "video":
            return TitleMainType.Video;
        default:
            return TitleMainType.Movie;
    }
}

// IMDb uses one-based calendar months. Reject rollovers such as February 30.
export function getDate(
    value?: {
        day?: number | null;
        month?: number | null;
        year?: number | null;
    } | null
): Date | undefined {
    if (!(value?.year && value.month && value.day) || value.year < 1 || value.year > 9999) {
        return;
    }
    const { year, month, day } = value;
    const date = new Date(2000, 0, 1);
    date.setFullYear(year, month - 1, day);
    if (date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day) {
        return date;
    }
}
