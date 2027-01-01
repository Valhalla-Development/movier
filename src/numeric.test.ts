import { afterEach, expect, mock, spyOn, test } from "bun:test";
import * as client from "./requestClient";
import { searchTitleByName } from "./titleSearcher";

afterEach(() => mock.restore());
const original = { media_type: "movie", id: 1, title: "Blade Runner", release_date: "1982-01-01" };
const sequel = { ...original, id: 2, title: "Blade Runner 2049", release_date: "2017-01-01" };
const options = { tmdbReadAccessToken: "fixture", limit: 1 };
test("literal sequel wins over original", async () => {
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ results: [original, sequel] })
        .mockResolvedValueOnce({ imdb_id: "tt2" });
    expect((await searchTitleByName("Blade Runner 2049", options))[0].name).toBe(sequel.title);
});
test("missing literal cannot silently select the original", async () => {
    spyOn(client, "tmdbGetRequest").mockResolvedValue({ results: [original] });
    expect(await searchTitleByName("Blade Runner 2049", { ...options, exactMatch: true })).toEqual(
        []
    );
});
test("bare release year can resolve a remake", async () => {
    spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ results: [] })
        .mockResolvedValueOnce({
            results: [original, { ...original, id: 3, release_date: "2020" }],
        })
        .mockResolvedValueOnce({ imdb_id: "tt3" });
    expect((await searchTitleByName("Blade Runner 2020", options))[0].titleYear).toBe(2020);
});
test("provider failures propagate during disambiguation", async () => {
    spyOn(client, "tmdbGetRequest").mockRejectedValue(new Error("Unavailable"));
    await expect(searchTitleByName("Blade Runner 2049", options)).rejects.toThrow("Unavailable");
});
