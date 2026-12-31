import { afterEach, expect, expectTypeOf, mock, spyOn, test } from "bun:test";
import { parse } from "graphql";
import { buildTitleQuery, selectedFields, titleDetailsQuery } from "../gql/titleDetailsQuery";
import type { ITitle } from "../index";
import { getTitleDetailsByIMDBId, getTitleDetailsByName, Language } from "../index";
import * as client from "../requestClient";
import { IMDBTitleDetailsResolver } from "./IMDBTitleDetailsResolver";

const id = "tt0042";
const url = `https://www.imdb.com/title/${id}/`;
const title = {
    id,
    titleText: { text: "Example" },
    titleType: { id: "tvSeries" },
    releaseYear: { year: 2020, endYear: 2024 },
    ratingsSummary: { aggregateRating: 8, voteCount: 120 },
};

afterEach(() => mock.restore());

test("empty selections and local source details make no provider calls", async () => {
    const api = spyOn(client, "graphqlRequest").mockResolvedValue({ title });
    const tmdb = spyOn(client, "tmdbGetRequest").mockResolvedValue({});
    expect(await getTitleDetailsByIMDBId(id, { select: {} })).toEqual({});
    const local = await getTitleDetailsByIMDBId(id, {
        tmdbReadAccessToken: "fixture",
        select: { mainSource: true, detailsLang: true, trailers: false, casts: false },
    });
    expect(local).toEqual({
        mainSource: { sourceId: id, sourceType: "IMDB", sourceUrl: url },
        detailsLang: Language.English,
    });
    expect(api).not.toHaveBeenCalled();
    expect(tmdb).not.toHaveBeenCalled();
    expectTypeOf(local).toMatchTypeOf<Pick<ITitle, "mainSource" | "detailsLang">>();
    expectTypeOf<keyof typeof local>().toEqualTypeOf<"mainSource" | "detailsLang">();
});

test("selection fetches only dependencies and deduplicates shared fields", async () => {
    const api = spyOn(client, "graphqlRequest").mockResolvedValue({ title });
    const tmdb = spyOn(client, "tmdbGetRequest").mockResolvedValue({});
    const result = await getTitleDetailsByIMDBId(id, {
        select: {
            name: true,
            mainRate: true,
            allRates: true,
            dates: true,
            titleYear: true,
            trailers: false,
        },
        tmdbReadAccessToken: "fixture",
    });
    const [[query]] = api.mock.calls;
    expect(parse(query).definitions).toHaveLength(1);
    expect(query).not.toMatch(/images|awardNominations|credits|akas|quotes/u);
    expect(query.match(/ratingsSummary/gu)).toHaveLength(1);
    expect(query.match(/releaseYear/gu)).toHaveLength(1);
    expect(query).toContain("titleType");
    expect(result.dates.isEnded).toBe(true);
    expect(result.titleYear).toBe(2020);
    expect(result.mainRate).toEqual(result.allRates[0]);
    expect(result.name).toBe("Example");
    expect(Object.keys(result).sort()).toEqual([
        "allRates",
        "dates",
        "mainRate",
        "name",
        "titleYear",
    ]);
    expect(tmdb).not.toHaveBeenCalled();
});

test("every individual field produces a valid query or is resolved locally", () => {
    const keys = selectedFields();
    const local = ["detailsLang", "mainSource", "allSources", "trailers"];
    for (const key of keys) {
        const query = buildTitleQuery([key]);
        if (local.includes(key)) {
            expect(query).toBe("");
        } else {
            expect(parse(query).definitions).toHaveLength(1);
        }
    }
    const select = { name: true, "untrusted { text }": true };
    expect(selectedFields(select)).toEqual(["name"]);
});

test("trailer-only selection skips IMDb and still supports by-name search", async () => {
    const api = spyOn(client, "graphqlRequest").mockResolvedValue({ title });
    const tmdb = spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ results: [{ id: 42, title: "Example", media_type: "movie" }] })
        .mockResolvedValueOnce({ imdb_id: id })
        .mockResolvedValueOnce({ movie_results: [{ id: 42 }] })
        .mockResolvedValueOnce({ results: [{ site: "YouTube", type: "Trailer", key: "video" }] });
    const result = await getTitleDetailsByName(
        "Example",
        { tmdbReadAccessToken: "fixture" },
        { select: { trailers: true } }
    );
    expectTypeOf<keyof typeof result>().toEqualTypeOf<"trailers">();
    expect(Object.keys(result)).toEqual(["trailers"]);
    expect(result.trailers[0].sourceUrl).toContain("watch?v=video");
    expect(api).not.toHaveBeenCalled();
    expect(tmdb).toHaveBeenCalledTimes(4);
});

test("concurrent lookups stay independent and no selection preserves the complete title", async () => {
    const api = spyOn(client, "graphqlRequest")
        .mockResolvedValueOnce({ title: { id, titleText: title.titleText } })
        .mockResolvedValueOnce({ title: { id, releaseYear: title.releaseYear } })
        .mockResolvedValueOnce({ title });
    const resolver = new IMDBTitleDetailsResolver(url);
    const [first, second] = await Promise.all([
        resolver.getDetails({ select: { name: true } }),
        resolver.getDetails({ select: { titleYear: true } }),
    ]);
    expect(first).toEqual({ name: "Example" });
    expect(second).toEqual({ titleYear: 2020 });
    const full = await resolver.getDetails();
    expectTypeOf(full).toEqualTypeOf<ITitle>();
    expect(Object.keys(full)).toEqual(selectedFields());
    expect(api.mock.calls[2][0]).toBe(titleDetailsQuery);
});
