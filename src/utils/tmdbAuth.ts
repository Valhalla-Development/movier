export interface TMDBCredentials {
    tmdbApiKey?: string;
    tmdbReadAccessToken?: string;
}

export function tmdbCredential({ tmdbApiKey, tmdbReadAccessToken }: TMDBCredentials) {
    if (tmdbApiKey !== undefined) {
        if (
            tmdbReadAccessToken !== undefined ||
            typeof tmdbApiKey !== "string" ||
            !/^[a-zA-Z0-9_-]+$/u.test(tmdbApiKey.trim())
        ) {
            throw new TypeError("Provide a single valid TMDB credential");
        }
        return { tmdbApiKey: tmdbApiKey.trim() };
    }
    if (tmdbReadAccessToken === undefined) {
        return "";
    }
    if (typeof tmdbReadAccessToken !== "string") {
        throw new TypeError("Invalid TMDB token");
    }
    const token = tmdbReadAccessToken
        .trim()
        .replace(/^Bearer[ ]+/iu, "")
        .trim();
    if (token && !/^[\w.~/+=-]+$/u.test(token)) {
        throw new TypeError("Invalid TMDB token");
    }
    return token;
}
