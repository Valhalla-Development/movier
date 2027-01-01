import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import movier, {
    getPersonDetailsByIMDBId,
    getPersonDetailsByName,
    getPersonDetailsByUrl,
    getTitleDetailsByIMDBId,
    getTitleDetailsByName,
    getTitleDetailsByUrl,
    TitleMainType,
} from "./index";
import * as client from "./requestClient";

const options = {
    tmdbReadAccessToken: "fixture",
    signal: new AbortController().signal,
    timeoutMs: 400,
};

describe("public entry points", () => {
    afterEach(() => mock.restore());

    it("rejects invalid or mismatched inputs before any network calls", async () => {
        const api = spyOn(client, "graphqlRequest").mockRejectedValue(new Error("unexpected"));
        const page = spyOn(client, "getRequest").mockRejectedValue(new Error("unexpected"));
        await expect(getPersonDetailsByUrl("https://example.org/name/nm1/")).rejects.toThrow(
            TypeError
        );
        await expect(getTitleDetailsByUrl("https://www.imdb.com/name/nm1/")).rejects.toThrow(
            TypeError
        );
        await expect(getTitleDetailsByIMDBId("tt123/../tt456")).rejects.toThrow(TypeError);
        await expect(getPersonDetailsByIMDBId("tt123")).rejects.toThrow(TypeError);
        expect(api).not.toHaveBeenCalled();
        expect(page).not.toHaveBeenCalled();
    });

    it("supports mobile and localized links, shared subpages and IDs with trailing slashes", async () => {
        const api = spyOn(client, "graphqlRequest").mockResolvedValue({
            title: { id: "tt1", titleText: { text: "One" } },
        });
        const byUrl = await getTitleDetailsByUrl(
            "https://m.imdb.com/fr/title/tt1/reference/?ref_=x"
        );
        const byId = await getTitleDetailsByIMDBId(" tt1/ ");
        expect(byUrl.mainSource).toEqual(byId.mainSource);
        expect(api.mock.calls.map((call) => call[1])).toEqual([
            { titleId: "tt1" },
            { titleId: "tt1" },
        ]);
    });

    it("resolves one title ID, passes through filters and loads its trailers", async () => {
        expect(movier).toBe(getTitleDetailsByName);
        const tmdb = spyOn(client, "tmdbGetRequest")
            .mockResolvedValueOnce({
                results: [
                    { media_type: "tv", id: 101, name: "One", first_air_date: "2001" },
                    { media_type: "tv", id: 102, name: "One", first_air_date: "2002" },
                    { media_type: "tv", id: 103, name: "One", first_air_date: "2002" },
                ],
            })
            .mockResolvedValueOnce({ imdb_id: "tt2" })
            .mockResolvedValueOnce({ tv_results: [{ id: 102 }] })
            .mockResolvedValueOnce({
                results: [{ type: "Trailer", site: "YouTube", key: "sample" }],
            });
        const api = spyOn(client, "graphqlRequest").mockResolvedValue({
            title: { id: "tt2", titleText: { text: "One" } },
        });
        const result = await movier("One", {
            ...options,
            year: 2002,
            page: 3,
            specificType: TitleMainType.Series,
        });
        expect(result.trailers[0].sourceUrl).toBe("https://www.youtube.com/watch?v=sample");
        expect(tmdb.mock.calls.map(([path]) => path)).toEqual([
            "/search/multi",
            "/tv/102/external_ids",
            "/find/tt2",
            "/tv/102/videos",
        ]);
        expect(tmdb.mock.calls[0][2]?.page).toBe(3);
        expect(api.mock.calls[0][2]).toEqual({ signal: options.signal, timeoutMs: 400 });
    });

    it("only resolves the first usable person ID and keeps credentials out of IMDb requests", async () => {
        const tmdb = spyOn(client, "tmdbGetRequest")
            .mockResolvedValueOnce({
                results: [
                    { id: 1, name: "First" },
                    { id: 2, name: "Second" },
                    { id: 3, name: "Third" },
                ],
            })
            .mockResolvedValueOnce({ imdb_id: null })
            .mockResolvedValueOnce({ imdb_id: "nm2" });
        const api = spyOn(client, "graphqlRequest").mockResolvedValue({
            name: { id: "nm2", nameText: { text: "Second" } },
        });
        const page = spyOn(client, "getRequest").mockResolvedValue({ data: "", status: 200 });
        const result = await getPersonDetailsByName("Actor", options);
        expect(result.mainSource.sourceId).toBe("nm2");
        expect(tmdb).toHaveBeenCalledTimes(3);
        const request = { signal: options.signal, timeoutMs: 400 };
        expect(api.mock.calls[0].slice(1)).toEqual([{ id: "nm2" }, request]);
        expect(page.mock.calls.map((call) => call[2])).toEqual([request, request]);
    });

    it("distinguishes no matches from network failures and preserves abort reasons", async () => {
        spyOn(client, "tmdbGetRequest").mockResolvedValue({ results: [] });
        await expect(getTitleDetailsByName("Missing", options)).rejects.toMatchObject({
            code: "NOT_FOUND",
        });
        await expect(getPersonDetailsByName("Missing", options)).rejects.toMatchObject({
            code: "NOT_FOUND",
        });
        const reason = new Error("Stop");
        const signal = AbortSignal.abort(reason);
        await expect(getTitleDetailsByIMDBId("tt123", { signal })).rejects.toBe(reason);
        await expect(getPersonDetailsByIMDBId("nm123", { signal })).rejects.toBe(reason);
    });
});
