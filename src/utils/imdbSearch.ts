import { IMDBPathType, Source } from "../literals";
import { convertIMDBTitleIdToUrl } from "./convertIMDBTitleIdToUrl";
import { extractIMDBIdFromUrl } from "./extractIMDBIdFromUrl";
import type { HtmlNode } from "./html";
import { attr, elements, textContent } from "./html";
import { isIMDBId } from "./imdb";
import { searchText } from "./searchQuery";

export function imdbSearchMatch(prefix: "nm" | "tt", id: unknown, label: unknown, image: unknown) {
    const name = searchText(label);
    if (!(name && isIMDBId(id, prefix))) {
        return;
    }
    const type = prefix === "tt" ? IMDBPathType.Title : IMDBPathType.Name;
    const url = convertIMDBTitleIdToUrl(id, type);
    return {
        name,
        source: { sourceId: id, sourceType: Source.IMDB, sourceUrl: url },
        thumbnailImageUrl: typeof image === "string" ? image : "",
        url,
    };
}

export function readIMDBSearchRow(row: HtmlNode, prefix: "nm" | "tt", legacy: boolean) {
    const cell = legacy
        ? (elements(row, undefined, "result_text")[0] ?? elements(row, "td")[1])
        : row;
    // An image or promotional link can precede the result's actual title.
    const links = elements(cell, "a");
    const anchor = links.find((link) => extractIMDBIdFromUrl(attr(link, "href") ?? "", prefix));
    if (!anchor) {
        return;
    }
    const [nameNode] = elements(cell, undefined, "ipc-metadata-list-summary-item__t");
    const label = textContent(nameNode) || textContent(anchor);
    const match = imdbSearchMatch(
        prefix,
        extractIMDBIdFromUrl(attr(anchor, "href") ?? "", prefix),
        label,
        attr(elements(row, "img")[0], "src")
    );
    if (!match) {
        return;
    }
    // Exclude the title so a numeric name such as "1917" is never its own release year.
    const description = legacy
        ? textContent(cell).replace(label, "")
        : elements(row, undefined, "ipc-metadata-list-summary-item__tl").map(textContent).join(" ");
    return { match, description: searchText(description) };
}
