import { IMDB_BASE_URL } from "../constants";
import { IMDBPathType } from "../literals";
import { isIMDBId } from "./imdb";

export function convertIMDBTitleIdToUrl(titleId: string, type: IMDBPathType = IMDBPathType.Title) {
    const normalized = titleId.trim().replace(/\/+$/u, "");
    const prefix = type === IMDBPathType.Title ? "tt" : "nm";
    return isIMDBId(normalized, prefix) ? `${IMDB_BASE_URL}/${type}/${normalized}/` : "";
}
