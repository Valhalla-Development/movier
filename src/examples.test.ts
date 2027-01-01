import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtempDisposable, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateExampleResults } from "../scripts/generateExampleResults";
import * as client from "./requestClient";

afterEach(() => mock.restore());

function searchFixtures() {
    return spyOn(client, "tmdbGetRequest")
        .mockRejectedValue(new Error("Unexpected request"))
        .mockResolvedValueOnce({ results: [{ media_type: "movie", id: 1, title: "Interstellar" }] })
        .mockResolvedValueOnce({ imdb_id: "tt0816692" })
        .mockResolvedValueOnce({ results: [{ id: 2, name: "Jennifer Lawrence" }] })
        .mockResolvedValueOnce({ imdb_id: "nm2225369" })
        .mockResolvedValueOnce({ movie_results: [] });
}

test("writes all four examples with one search per subject and no credentials in files", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "movier-example-"));
    const tmdb = searchFixtures();
    spyOn(client, "getRequest").mockResolvedValue({ data: "", status: 200 });
    spyOn(client, "graphqlRequest")
        .mockResolvedValueOnce({ title: { id: "tt0816692", titleText: { text: "Interstellar" } } })
        .mockResolvedValueOnce({
            name: { id: "nm2225369", nameText: { text: "Jennifer Lawrence" } },
        });
    const log = spyOn(console, "log").mockImplementation(() => undefined);
    await generateExampleResults(dir.path, {
        TMDB_READ_ACCESS_TOKEN: "fixture-current",
        TMDB_ACCESS_TOKEN: "fixture-legacy",
    });
    expect(tmdb.mock.calls.every(([, token]) => token === "fixture-current")).toBe(true);
    expect(tmdb).toHaveBeenCalledTimes(5);
    const files = await readdir(dir.path);
    expect(files).toHaveLength(4);
    expect(log).toHaveBeenCalledTimes(4);
    const contents = await Promise.all(files.map((file) => readFile(join(dir.path, file), "utf8")));
    for (const data of contents) {
        expect(data).not.toContain("fixture-");
        expect(JSON.parse(data)).toBeDefined();
    }
});

test("rejects missing configuration and preserves snapshots on provider failure", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "movier-example-"));
    const file = join(dir.path, "interstellarTitleResults.json");
    await writeFile(file, "previous");
    const tmdb = searchFixtures();
    await expect(generateExampleResults(dir.path, {})).rejects.toThrow("TMDB_READ_ACCESS_TOKEN");
    expect(tmdb).not.toHaveBeenCalled();
    spyOn(client, "getRequest").mockResolvedValue({ data: "", status: 200 });
    spyOn(client, "graphqlRequest").mockRejectedValue(new Error("IMDb unavailable"));
    await expect(
        generateExampleResults(dir.path, { TMDB_ACCESS_TOKEN: "fixture-legacy" })
    ).rejects.toThrow("IMDb unavailable");
    expect(tmdb.mock.calls[0][1]).toBe("fixture-legacy");
    expect(await readFile(file, "utf8")).toBe("previous");
});
