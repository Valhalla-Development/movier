export function getIMDBFullSizeImageFromThumbnailUrl(thumbnailUrl?: string): string {
    if (!thumbnailUrl || typeof thumbnailUrl !== "string") {
        return "";
    }
    if (/@.+/iu.test(thumbnailUrl)) {
        return `${thumbnailUrl.split("@").slice(0, -1).join("@")}@.jpg`;
    }
    if (/\._V1.+/iu.test(thumbnailUrl)) {
        return `${thumbnailUrl.split("._V1").slice(0, -1).join("")}.jpg`;
    }
    return "";
}
