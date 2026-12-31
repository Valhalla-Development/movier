import { IMDB_BASE_URL } from "../constants";
import { isIMDBUrl } from "./imdb";

export function convertIMDBPathToIMDBUrl(path?: string): string {
    if (!path) {
        return "";
    }
    const url = URL.parse(path, IMDB_BASE_URL);
    if (!(url && isIMDBUrl(url))) {
        return "";
    }
    url.searchParams.delete("ref_");
    url.searchParams.delete("ref");
    return url.href;
}
