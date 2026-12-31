import type { HtmlNode } from "./html";
import { attr, elements, parseHTML, textContent } from "./html";

export function extractNextDataFromHTML<T = unknown>(html: string | HtmlNode): T | undefined {
    const page = typeof html === "string" ? parseHTML(html) : html;
    const script = elements(page, "script").find((node) => attr(node, "id") === "__NEXT_DATA__");
    if (!script) {
        return;
    }
    try {
        const data: unknown = JSON.parse(textContent(script));
        if (data && typeof data === "object" && !Array.isArray(data)) {
            return data as T;
        }
    } catch {
        // Malformed page data lets the caller fall back to HTML parsing.
    }
}
