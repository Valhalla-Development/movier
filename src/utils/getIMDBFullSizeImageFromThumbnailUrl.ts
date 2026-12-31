export function getIMDBFullSizeImageFromThumbnailUrl(thumbnailUrl?: string): string {
    if (!thumbnailUrl || typeof thumbnailUrl !== "string") {
        return "";
    }
    const url = URL.parse(thumbnailUrl);
    if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
        return "";
    }
    // Transform the filename only. Image IDs and signed query strings can contain @.
    url.pathname = url.pathname.replace(/\._V1[^/]*\.(?:jpg|jpeg|png|webp)$/iu, ".jpg");
    return url.href;
}
