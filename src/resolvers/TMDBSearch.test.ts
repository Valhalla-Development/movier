import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { TitleMainType } from "../literals";
import { MovierError } from "../MovierError";
import { searchPersonByName } from "../personSearcher";
import * as client from "../requestClient";
import { searchTitleByName } from "../titleSearcher";

const options = { tmdbReadAccessToken: "fixture" };

function searchRequests(results: unknown[]) {
    return spyOn(client, "tmdbGetRequest")
        .mockRejectedValue(new Error("Unexpected TMDB request"))
        .mockResolvedValueOnce({ results });
}

function people(count: number) {
    return Array.from({ length: count }, (_, index) => ({ id: index + 1, name: `Actor ${index}` }));
}

describe("TMDB search options", () => {
    afterEach(() => mock.restore());

    it("validates empty queries and out-of-range options before any request", async () => {
        const requests = searchRequests([]);
        await expect(searchTitleByName("  ", options)).rejects.toThrow(TypeError);
        await expect(searchPersonByName("\n", options)).rejects.toThrow(TypeError);
        await expect(searchPersonByName("a", { ...options, page: 0 })).rejects.toThrow(RangeError);
        await expect(searchTitleByName("a", { ...options, page: 501 })).rejects.toThrow(RangeError);
        await expect(searchPersonByName("a", { ...options, limit: 1.5 })).rejects.toThrow(
            RangeError
        );
        await expect(searchTitleByName("a", { ...options, limit: 26 })).rejects.toThrow(RangeError);
        await expect(searchTitleByName("a", { ...options, year: 19 })).rejects.toThrow(RangeError);
        expect(requests).not.toHaveBeenCalled();
    });

    it("normalizes queries, matches original titles and prioritizes the hinted year before limiting", async () => {
        const item = { media_type: "movie", title: "The One", original_title: "Le Seul" };
        const requests = searchRequests([
            { ...item, id: 1, release_date: "2001-11-22" },
            { ...item, id: 2, release_date: "1999-01-01" },
        ]).mockResolvedValueOnce({ imdb_id: "tt0000002" });
        const result = await searchTitleByName("  le    seul  (1999) ", {
            tmdbReadAccessToken: " fixture ",
            limit: 1,
            exactMatch: true,
            page: 2,
        });
        expect(result).toMatchObject([{ name: "The One", aka: "Le Seul", titleYear: 1999 }]);
        expect(requests.mock.calls[0].slice(0, 3)).toEqual([
            "/search/multi",
            "fixture",
            { query: "le seul", page: 2 },
        ]);
        expect(requests.mock.calls[1][0]).toBe("/movie/2/external_ids");
        expect(requests).toHaveBeenCalledTimes(2);
    });

    it("filters by explicit year and series type before requesting external IDs", async () => {
        const series = { media_type: "tv", name: "Twin Peaks" };
        const requests = searchRequests([
            { id: 1, media_type: "person", name: "Twin Peaks" },
            { id: 2, media_type: "movie", title: "Twin Peaks", release_date: "1990-01-01" },
            { ...series, id: 3, first_air_date: "2017-05-21" },
            { ...series, id: 4, first_air_date: "1990-04-08" },
        ]).mockResolvedValueOnce({ imdb_id: "tt0098936" });
        const result = await searchTitleByName("Twin Peaks", {
            ...options,
            specificType: TitleMainType.Series,
            year: 1990,
        });
        expect(result).toMatchObject([{ titleType: TitleMainType.Series, titleYear: 1990 }]);
        expect(requests.mock.calls[1][0]).toBe("/tv/4/external_ids");
        expect(requests).toHaveBeenCalledTimes(2);
    });

    it("keeps a numeric title suffix when year is null", async () => {
        const requests = searchRequests([]);
        await searchTitleByName("Blade Runner 2049", { ...options, year: null });
        expect(requests.mock.calls[0][2]?.query).toBe("Blade Runner 2049");
    });

    it("passes page, cancellation and timeout options through both person requests", async () => {
        const requests = searchRequests([
            { id: 1, name: "Inexact" },
            { id: 2, name: "Alice Smith" },
        ]).mockResolvedValueOnce({ imdb_id: "nm0000002" });
        const request = { signal: new AbortController().signal, timeoutMs: 1700 };
        const result = await searchPersonByName(" ALICE  smith ", {
            ...options,
            ...request,
            page: 3,
            exactMatch: true,
        });
        expect(result).toMatchObject([{ name: "Alice Smith", matchScore: 20 }]);
        expect(requests.mock.calls).toEqual([
            ["/search/person", "fixture", { page: 3, query: "ALICE smith" }, request],
            ["/person/2/external_ids", "fixture", undefined, request],
        ]);
    });
});

describe("TMDB external ID resolution", () => {
    afterEach(() => mock.restore());

    it("skips malformed candidates, duplicate paths, invalid IDs and duplicate IMDb matches", async () => {
        const requests = searchRequests([
            null,
            { id: 0, name: "Invalid" },
            { id: 9, name: {} },
            { id: "../path", name: "Bad" },
            { id: 1, name: "One" },
            { id: 1, name: "One" },
            { id: 2, name: "Two" },
            { id: 3, name: "Three" },
            { id: 4, name: "Four" },
            { id: 5, name: "Five" },
        ])
            .mockResolvedValueOnce({ imdb_id: "tt0000001" })
            .mockResolvedValueOnce({ imdb_id: "nm0000002" })
            .mockResolvedValueOnce({ imdb_id: "nm0000002" })
            .mockResolvedValueOnce({ imdb_id: "nm0000004" });
        const result = await searchPersonByName("actor", { ...options, limit: 2 });
        expect(result.map((person) => person.name)).toEqual(["Two", "Four"]);
        expect(requests.mock.calls.slice(1).map(([path]) => path)).toEqual([
            "/person/1/external_ids",
            "/person/2/external_ids",
            "/person/3/external_ids",
            "/person/4/external_ids",
        ]);
    });

    it("keeps ranked matches when another lookup fails or has no IMDb mapping", async () => {
        const requests = searchRequests(people(4))
            .mockRejectedValueOnce(new Error("Stale row"))
            .mockResolvedValueOnce({ imdb_id: null })
            .mockResolvedValueOnce({ imdb_id: "nm0000003" });
        const result = await searchPersonByName("actor", { ...options, limit: 1 });
        expect(result).toMatchObject([{ name: "Actor 2" }]);
        expect(requests).toHaveBeenCalledTimes(4);
    });

    it("distinguishes invalid payloads from no matches", async () => {
        spyOn(client, "tmdbGetRequest")
            .mockResolvedValueOnce({})
            .mockResolvedValueOnce({ results: "invalid" })
            .mockResolvedValueOnce({ results: [] });
        await expect(searchPersonByName("actor", options)).rejects.toMatchObject({
            code: "INVALID_RESPONSE",
        });
        await expect(searchTitleByName("title", options)).rejects.toMatchObject({
            code: "INVALID_RESPONSE",
        });
        expect(await searchTitleByName("title", options)).toEqual([]);
    });

    it("limits consecutive timeout batches without discarding successful matches", async () => {
        const timeout = new MovierError("TIMEOUT", "Timed out");
        const requests = searchRequests(people(25)).mockRejectedValue(timeout);
        await expect(searchPersonByName("actor", { ...options, limit: 1 })).rejects.toBe(timeout);
        expect(requests).toHaveBeenCalledTimes(3);
        requests
            .mockClear()
            .mockResolvedValueOnce({ results: people(25) })
            .mockRejectedValueOnce(timeout)
            .mockResolvedValueOnce({ imdb_id: "nm2" });
        const result = await searchPersonByName("actor", { ...options, limit: 2 });
        expect(result.map((person) => person.source.sourceId)).toEqual(["nm2"]);
        expect(requests).toHaveBeenCalledTimes(5);
    });

    it("reports an outage when no requests succeed", async () => {
        searchRequests(people(3)).mockRejectedValue(new Error("Lookup failed"));
        await expect(searchPersonByName("actor", options)).rejects.toThrow("Lookup failed");
    });

    it.each([401, 403, 429])("propagates HTTP %i even with partial results", async (status) => {
        const failure = Object.assign(new Error("Blocked"), { status });
        const requests = searchRequests(people(8))
            .mockResolvedValueOnce({ imdb_id: "nm0000001" })
            .mockRejectedValueOnce(failure);
        await expect(searchPersonByName("actor", options)).rejects.toBe(failure);
        expect(requests).toHaveBeenCalledTimes(5);
    });

    it("bounds concurrent requests and preserves rank when responses arrive out of order", async () => {
        const pending = Promise.withResolvers<{ imdb_id: string }>();
        const requests = searchRequests(people(5))
            .mockReturnValueOnce(pending.promise)
            .mockResolvedValueOnce({ imdb_id: "nm0000002" })
            .mockResolvedValueOnce({ imdb_id: "nm0000003" })
            .mockResolvedValueOnce({ imdb_id: "nm0000004" })
            .mockResolvedValueOnce({ imdb_id: "nm0000005" });
        const results = searchPersonByName("actor", options);
        await Promise.resolve();
        expect(requests).toHaveBeenCalledTimes(5);
        pending.resolve({ imdb_id: "nm0000001" });
        expect((await results).map((item) => item.name)).toEqual(
            people(5).map((item) => item.name)
        );
    });

    it("stops requesting more IDs once cancelled", async () => {
        const controller = new AbortController();
        const requests = searchRequests(people(6)).mockResolvedValue({ imdb_id: null });
        const results = searchPersonByName("actor", { ...options, signal: controller.signal });
        await Promise.resolve();
        controller.abort(new Error("Search cancelled"));
        await expect(results).rejects.toThrow("Search cancelled");
        expect(requests).toHaveBeenCalledTimes(5);
    });
});
