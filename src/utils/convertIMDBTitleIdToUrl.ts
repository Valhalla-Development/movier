import { IMDBPathType } from "./../literals";
import { convertIMDBPathToIMDBUrl } from "./convertIMDBPathToIMDBUrl";

export function convertIMDBTitleIdToUrl(titleId: string, type: IMDBPathType = IMDBPathType.Title) {
    const normalizedTitleId = titleId.replace(/\/+$/u, "");
    const path = `/${type}/${normalizedTitleId}/`;
    return convertIMDBPathToIMDBUrl(path);
}
