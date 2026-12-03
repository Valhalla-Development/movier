const NEXT_DATA_REGEX =
    /<script id="__NEXT_DATA__" type="application\/json">(?<data>[\s\S]+?)<\/script>/u;

export function extractNextDataFromHTML<T = unknown>(html: string): T | undefined {
    const data = NEXT_DATA_REGEX.exec(html)?.groups?.data;
    if (!data) {
        return;
    }
    try {
        return JSON.parse(data) as T;
    } catch {
        // Malformed page data lets the caller fall back to HTML parsing.
    }
}
