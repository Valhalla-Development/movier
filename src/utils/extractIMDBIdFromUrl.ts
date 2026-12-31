import { IMDB_BASE_URL } from "../constants";
import { isIMDBId, isIMDBUrl } from "./imdb";

export function extractIMDBIdFromUrl(fullUrl: string, idPrefix: string): string {
    const url = URL.parse(fullUrl, IMDB_BASE_URL);
    if (!(url && isIMDBUrl(url)) || (idPrefix !== "tt" && idPrefix !== "nm")) {
        return "";
    }
    const parts = url.pathname.split("/");
    const path = idPrefix === "tt" ? "title" : "name";
    const index = parts.indexOf(path);
    const id = parts[index + 1];
    return index > 0 && isIMDBId(id, idPrefix) ? id : "";
}
