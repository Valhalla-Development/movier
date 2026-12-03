export function extractIMDBIdFromUrl(fullUrl: string, idPrefix: string): string {
    const matchRegexp = new RegExp(`^${idPrefix}\\d+$`, "u");
    return (
        fullUrl
            .replace(/\/$/u, "")
            .replace(/\?.+$/u, "")
            .split("/")
            .filter((i) => matchRegexp.test(i))
            .pop() || ""
    );
}
