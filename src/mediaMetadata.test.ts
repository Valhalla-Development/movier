import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { getMediaMetadata, MovierError } from "./index";
import * as client from "./requestClient";

const imdbId = "tt0816692";
const movie = { type: "movie", imdbId } as const;
const episode = { type: "episode", season: 0, episode: 2, tmdbId: 42 } as const;
const auth = { tmdbApiKey: "fixture" };
const film = {
    id: 42,
    imdb_id: imdbId,
    title: "Localized",
    release_date: "2014-11-01",
    poster_path: "/film.jpg",
    vote_average: 7.5,
    vote_count: 100,
};
const show = { id: 42, name: "Series", first_air_date: "2021-01-01", poster_path: "/show.jpg" };
const season = {
    season_number: 0,
    poster_path: "/season.jpg",
    episodes: [
        { episode_number: 1, name: "Other" },
        { episode_number: 2, name: "Special", still_path: "/still.jpg" },
    ],
};
const found = { movie_results: [{ id: 42 }], tv_results: [{ id: 47 }] };
function rating(value: unknown, votes: unknown, id = imdbId) {
    return { title: { id, ratingsSummary: { aggregateRating: value, voteCount: votes } } };
}
afterEach(() => mock.restore());

test("fetches just the lightweight IMDb rating without a credential", async () => {
    const api = spyOn(client, "graphqlRequest").mockResolvedValue(rating(8.6, 500));
    const tmdb = spyOn(client, "tmdbGetRequest").mockRejectedValue(new Error("unexpected"));
    const result = await getMediaMetadata(movie, { select: { rating: true } });
    expect(result).toEqual({
        rating: { value: 8.6, votes: 500, source: "imdb" },
        status: "ok",
        issues: [],
    });
    expect(api.mock.calls[0][0]).not.toContain("credits");
    expect(tmdb).not.toHaveBeenCalled();
});
test("localizes by IMDb ID and prioritizes IMDb over TMDB", async () => {
    spyOn(client, "graphqlRequest").mockResolvedValue(rating(9, 5));
    const tmdb = spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce(found)
        .mockResolvedValueOnce(film);
    const result = await getMediaMetadata(movie, { ...auth, language: "fr-FR" });
    expect(result).toMatchObject({
        status: "ok",
        title: "Localized",
        year: 2014,
        tmdbId: 42,
        rating: { source: "imdb", value: 9 },
    });
    expect(tmdb.mock.calls.map(([path]) => path)).toEqual(["/find/tt0816692", "/movie/42"]);
    expect(tmdb.mock.calls[1][2]?.language).toBe("fr-FR");
    expect(JSON.stringify(result)).not.toContain("fixture");
});
test("recovers a valid TMDB score on IMDb outage and reports retry timing", async () => {
    spyOn(client, "graphqlRequest").mockRejectedValue(
        new MovierError("HTTP_ERROR", "Busy", 429, 120)
    );
    spyOn(client, "tmdbGetRequest").mockResolvedValueOnce(found).mockResolvedValueOnce(film);
    const result = await getMediaMetadata(movie, { ...auth, select: { rating: true } });
    expect(result).toMatchObject({
        status: "partial",
        retryAfterSeconds: 120,
        rating: { source: "tmdb", votes: 100, value: 7.5 },
    });
    expect(result.issues[0]).toMatchObject({ provider: "imdb", status: 429, code: "rate_limited" });
});
test.each([0, -1, 1.2, undefined, "100"])("rejects unusable votes %p", async (votes) => {
    spyOn(client, "graphqlRequest").mockResolvedValue(rating(7, votes));
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce(found)
        .mockResolvedValueOnce({ ...film, vote_count: votes });
    expect((await getMediaMetadata(movie, auth)).rating).toBeUndefined();
});
test("resolves the exact show and special with language and episode-specific images", async () => {
    const tmdb = spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce(found)
        .mockResolvedValueOnce({ ...show, id: 47 })
        .mockResolvedValueOnce(season);
    const result = await getMediaMetadata(
        { type: "episode", imdbId, season: 0, episode: 2 },
        { tmdbReadAccessToken: "fixture", language: "de-DE" }
    );
    expect(result).toMatchObject({
        title: "Series",
        year: 2021,
        episodeTitle: "Special",
        tmdbId: 47,
        status: "ok",
    });
    expect(result.poster).toEndWith("/season.jpg");
    expect(result.still).toEndWith("/still.jpg");
    expect(tmdb.mock.calls.map(([path]) => path)).toEqual([
        "/find/tt0816692",
        "/tv/47",
        "/tv/47/season/0",
    ]);
});
test("episode-only selections skip show requests", async () => {
    const tmdb = spyOn(client, "tmdbGetRequest").mockResolvedValue(season);
    expect(await getMediaMetadata(episode, { ...auth, select: { episodeTitle: true } })).toEqual({
        episodeTitle: "Special",
        status: "ok",
        issues: [],
    });
    expect(tmdb).toHaveBeenCalledTimes(1);
});
test("keeps show poster when the season is unavailable", async () => {
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce(show)
        .mockRejectedValueOnce(new MovierError("TIMEOUT", "Timeout"));
    const result = await getMediaMetadata(episode, auth);
    expect(result.poster).toEndWith("/show.jpg");
    expect(result.retryAfterSeconds).toBe(60);
    expect(result.status).toBe("partial");
});
test("keeps season details when show metadata fails", async () => {
    spyOn(client, "tmdbGetRequest")
        .mockRejectedValueOnce(new MovierError("HTTP_ERROR", "Busy", 503))
        .mockResolvedValueOnce(season);
    const result = await getMediaMetadata(episode, auth);
    expect(result.title).toBeUndefined();
    expect(result.episodeTitle).toBe("Special");
    expect(result.status).toBe("partial");
});
test("season mismatch never supplies stills or posters", async () => {
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce(show)
        .mockResolvedValueOnce({ ...season, season_number: 1 });
    const result = await getMediaMetadata(episode, auth);
    expect(result.poster).toEndWith("/show.jpg");
    expect(result.still).toBeUndefined();
    expect(result.issues[0].code).toBe("mismatch");
});
test("discards ambiguous and missing mappings", async () => {
    const read = spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ tv_results: [show, show] })
        .mockResolvedValueOnce({ tv_results: [] });
    const input = { type: "series", imdbId } as const;
    expect((await getMediaMetadata(input, auth)).issues[0].code).toBe("ambiguous");
    expect((await getMediaMetadata(input, auth)).status).toBe("missing");
    expect(read).toHaveBeenCalledTimes(2);
});
test("rejects wrong identities across providers", async () => {
    spyOn(client, "graphqlRequest").mockResolvedValue(rating(8, 100, "tt9999999"));
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce(found)
        .mockResolvedValueOnce({ ...film, imdb_id: "tt9999999" });
    const result = await getMediaMetadata(movie, auth);
    expect(result.rating).toBeUndefined();
    expect(result.title).toBeUndefined();
    expect(result.issues.map((issue) => issue.code)).toEqual(["mismatch", "mismatch"]);
});
test("uses the external id from a direct film lookup to fetch the preferred score", async () => {
    spyOn(client, "graphqlRequest").mockResolvedValue(rating(8, 100));
    spyOn(client, "tmdbGetRequest").mockResolvedValue(film);
    const result = await getMediaMetadata({ type: "movie", tmdbId: 42 }, auth);
    expect(result.rating?.source).toBe("imdb");
    expect(result.imdbId).toBe(imdbId);
});
test("validates IDs, seasons, credentials and locale before dispatch", async () => {
    const read = spyOn(client, "tmdbGetRequest").mockResolvedValue({});
    await expect(getMediaMetadata({ ...episode, season: -1 }, auth)).rejects.toThrow(RangeError);
    await expect(getMediaMetadata({ ...episode, episode: 0 }, auth)).rejects.toThrow(RangeError);
    await expect(getMediaMetadata({ ...movie, imdbId: "tt12" }, auth)).rejects.toThrow(TypeError);
    await expect(getMediaMetadata({ ...movie, tmdbId: -1 }, auth)).rejects.toThrow(TypeError);
    await expect(getMediaMetadata(movie, { ...auth, language: "../" })).rejects.toThrow(TypeError);
    await expect(
        getMediaMetadata(movie, { ...auth, tmdbReadAccessToken: "fixture" })
    ).rejects.toThrow(TypeError);
    expect(read).not.toHaveBeenCalled();
});
test("preserves cancellation across provider stages", async () => {
    const controller = new AbortController();
    const reason = new Error("Stop");
    const read = spyOn(client, "tmdbGetRequest").mockImplementation(<T>() => {
        controller.abort(reason);
        return Promise.resolve(found as T);
    });
    await expect(
        getMediaMetadata({ type: "series", imdbId }, { ...auth, signal: controller.signal })
    ).rejects.toBe(reason);
    expect(read).toHaveBeenCalledTimes(1);
});
test("stops a multi-stage lookup at its overall deadline", async () => {
    const read = spyOn(client, "tmdbGetRequest").mockImplementation(
        <T>(
            _path: string,
            _token: string | { tmdbApiKey: string },
            _params?: unknown,
            request?: import("./interfaces").IRequestOptions
        ) =>
            new Promise<T>((_, reject) => {
                request?.signal?.addEventListener("abort", () => reject(new Error("stopped")));
            })
    );
    await expect(
        getMediaMetadata({ type: "series", imdbId }, { ...auth, timeoutMs: 15 })
    ).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(read).toHaveBeenCalledTimes(1);
});

test("rejects conflicting input mappings before reading any series metadata", async () => {
    const tmdb = spyOn(client, "tmdbGetRequest").mockResolvedValue(found);
    const result = await getMediaMetadata({ ...episode, imdbId }, auth);
    expect(result.issues[0].code).toBe("mismatch");
    expect(result.tmdbId).toBeUndefined();
    expect(tmdb).toHaveBeenCalledTimes(1);
});
test("preserves season art when the requested episode is missing and rejects unsafe paths", async () => {
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ ...show, poster_path: "//other.example/file.jpg" })
        .mockResolvedValueOnce({ ...season, episodes: [] });
    const result = await getMediaMetadata(episode, auth);
    expect(result.poster).toEndWith("/season.jpg");
    expect(result.episodeTitle).toBeUndefined();
    expect(result.issues[0].code).toBe("missing");
});
test("classifies authentication failures and ignores unsafe poster paths", async () => {
    const read = spyOn(client, "tmdbGetRequest")
        .mockRejectedValueOnce(new MovierError("HTTP_ERROR", "Denied", 401))
        .mockResolvedValueOnce({ ...show, poster_path: "/../file.jpg" });
    const input = { type: "series", tmdbId: 42 } as const;
    const result = await getMediaMetadata(input, auth);
    expect(result.issues[0]).toMatchObject({ code: "unauthorized", retryable: false });
    expect(result.retryAfterSeconds).toBeUndefined();
    expect((await getMediaMetadata(input, auth)).poster).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(2);
});
test("reuses complete TMDB find matches and avoids another film request", async () => {
    spyOn(client, "graphqlRequest").mockResolvedValue(rating(null, 0));
    const tmdb = spyOn(client, "tmdbGetRequest").mockResolvedValue({ movie_results: [film] });
    const result = await getMediaMetadata(movie, auth);
    expect(result.rating?.source).toBe("tmdb");
    expect(result.title).toBe(film.title);
    expect(tmdb).toHaveBeenCalledTimes(1);
});

test("retains a verified find summary on a failed detail request", async () => {
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ movie_results: [{ id: 42, title: "Preserved" }] })
        .mockRejectedValueOnce(new MovierError("TIMEOUT", "request timeout"));
    const result = await getMediaMetadata(movie, {
        ...auth,
        select: { title: true, poster: true },
    });
    expect(result.status).toBe("partial");
    expect(result.title).toBe("Preserved");
    expect(result.retryAfterSeconds).toBe(60);
});
test("an empty requested field is distinguishable from a successful local selection", async () => {
    spyOn(client, "tmdbGetRequest").mockResolvedValue({ id: 42, poster_path: null });
    const input = { type: "series", tmdbId: 42 } as const;
    expect((await getMediaMetadata(input, { ...auth, select: { poster: true } })).status).toBe(
        "missing"
    );
    expect((await getMediaMetadata(input, { select: { tmdbId: true } })).status).toBe("ok");
});
