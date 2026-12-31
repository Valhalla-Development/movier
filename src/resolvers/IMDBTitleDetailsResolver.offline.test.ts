import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import type { IMDBTitleApiRawData } from "../externalInterfaces/IMDBTitleApiRawData";
import { AwardOutcome, Genre, Source, TitleMainType } from "../literals";
import * as client from "../requestClient";
import { IMDBTitleDetailsResolver } from "./IMDBTitleDetailsResolver";

const id = "tt0816692";
const url = `https://www.imdb.com/title/${id}/`;

function mockTitle(fields: Partial<IMDBTitleApiRawData> = {}) {
    return spyOn(client, "graphqlRequest").mockResolvedValue({
        title: { id, titleText: { text: "Local title" }, ...fields },
    });
}

describe("IMDb title details", () => {
    afterEach(() => mock.restore());

    it("rejects malformed IDs locally and checks for missing titles before loading trailers", async () => {
        const graphql = spyOn(client, "graphqlRequest").mockResolvedValue({ title: null });
        const tmdb = spyOn(client, "tmdbGetRequest").mockResolvedValue({});
        const invalid = new IMDBTitleDetailsResolver("https://www.imdb.com/title/nm123/");
        await expect(invalid.getDetails()).rejects.toThrow(/title/iu);
        expect(graphql).not.toHaveBeenCalled();
        await expect(
            new IMDBTitleDetailsResolver(url).getDetails({ tmdbReadAccessToken: "token" })
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        graphql.mockResolvedValueOnce({ title: {} });
        await expect(new IMDBTitleDetailsResolver(url).getDetails()).rejects.toMatchObject({
            code: "INVALID_RESPONSE",
        });
        expect(tmdb).not.toHaveBeenCalled();
    });

    it("accepts sparse data and never fabricates release or box office years", async () => {
        mockTitle({
            titleText: null,
            originalTitleText: { text: "Original title" },
            akas: null,
            directors: { edges: null },
            keywords: null,
            metacritic: {},
            quotes: { edges: [null, {}, { node: { lines: null } }] },
        });
        const title = await new IMDBTitleDetailsResolver(url).getDetails();
        expect(title.name).toBe("Original title");
        expect(title.worldWideName).toBe(title.name);
        expect(title.mainSource).toEqual({ sourceId: id, sourceType: Source.IMDB, sourceUrl: url });
        expect(title.allRates).toEqual([title.mainRate]);
        expect(title.dates.startDate.getTime()).toBeNaN();
        expect(title.boxOffice?.opening.date.getTime()).toBeNaN();
        expect(title.allReleaseDates).toEqual([]);
        expect(title.quotes).toEqual([]);
        expect(title.directors).toEqual([]);
        expect(title.keywords).toEqual([]);
        expect(title.casts).toEqual([]);
        expect(title.trailers).toEqual([]);
    });

    it("ignores malformed nested lists without losing the rest of the title", async () => {
        const graphql = spyOn(client, "graphqlRequest").mockResolvedValue({
            title: {
                id,
                titleText: { text: 123 },
                originalTitleText: { text: "Fallback" },
                genres: { genres: {} },
                akas: {
                    edges: [
                        {
                            node: {
                                text: "Worldwide",
                                country: { text: "World-wide" },
                                attributes: [null],
                            },
                        },
                    ],
                },
                casts: { edges: [{ node: { characters: {}, name: { id: 42 } } }] },
                quotes: {
                    edges: [{ node: { lines: {} } }, { node: { lines: [{ characters: {} }] } }],
                },
                primaryImage: { names: {} },
                spokenLanguages: { spokenLanguages: {} },
                countriesOfOrigin: { countries: [null, { text: 123 }, { text: "Canada" }] },
            },
        });
        const resolver = new IMDBTitleDetailsResolver(url);
        const details = await resolver.getDetails();
        expect(details.name).toBe("Fallback");
        expect(details.worldWideName).toBe("Worldwide");
        expect(details.genres).toEqual([]);
        expect(details.casts[0].roles).toEqual([]);
        expect(details.quotes).toEqual([]);
        expect(details.posterImage.names).toEqual([]);
        expect(details.languages).toEqual([]);
        expect(details.countriesOfOrigin).toEqual(["Canada"]);
        graphql.mockResolvedValueOnce({});
        await expect(resolver.getDetails()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    });

    it("uses calendar months and ignores invalid dates without rolling them forward", async () => {
        mockTitle({
            releaseDate: { year: 2024, month: 12, day: null, country: { text: "Canada" } },
            releaseDates: {
                edges: [
                    { node: { year: 2024, month: 12, day: 31, country: { text: "France" } } },
                    { node: { year: 2024, month: 2, day: 29 } },
                    { node: { year: 2025, month: 2, day: 29 } },
                    { node: { year: 2025 } },
                    { node: { month: 3, day: 10 } },
                ],
            },
            openingWeekendGross: {
                gross: { total: { amount: 12_345 } },
                weekendEndDate: "2024-12-15",
            },
        });
        const title = await new IMDBTitleDetailsResolver(url).getDetails();
        expect(title.titleYear).toBe(2024);
        expect(title.dates.startDate).toEqual(new Date(2024, 11, 1));
        expect(title.dates.startCountry).toBe("Canada");
        expect(title.allReleaseDates).toEqual([
            { country: "France", date: new Date(2024, 11, 31) },
            { country: "", date: new Date(2024, 1, 29) },
            { country: "", date: new Date(2025, 0, 1) },
        ]);
        expect(title.boxOffice?.opening).toMatchObject({
            amount: 12_345,
            date: new Date(2024, 11, 15),
        });
    });

    it("finds the worldwide alias by country and preserves distinct aliases in order", async () => {
        mockTitle({
            akas: {
                edges: [
                    { node: { text: "Local title" } },
                    { node: { text: "International", country: { text: "World-wide" } } },
                    { node: null },
                    { node: { text: "Local title" } },
                ],
            },
            genres: { genres: [{ text: "Sci-Fi" }, null, { text: "Unknown" }] },
            titleType: { id: "tvEpisode" },
        });
        const title = await new IMDBTitleDetailsResolver(url).getDetails();
        expect(title.worldWideName).toBe("International");
        expect(title.otherNames).toEqual(["Local title", "International"]);
        expect(title.mainType).toBe(TitleMainType.SeriesEpisode);
        expect(title.genres).toEqual([Genre.SciFi]);
    });

    it("preserves short and working aliases without using them as the worldwide name", async () => {
        const country = { text: "World-wide" };
        const graphql = mockTitle({
            akas: {
                edges: [
                    { node: { text: "LT", country, attributes: [{ text: "short title" }] } },
                    { node: { text: "Draft", country, attributes: [{ text: "Working Title" }] } },
                ],
            },
            releaseYear: { year: 2011, endYear: null },
            goofs: { edges: [{ node: { text: { plainText: "Example" }, isSpoiler: true } }] },
        });
        const title = await new IMDBTitleDetailsResolver(url).getDetails();
        expect(title.worldWideName).toBe("Local title");
        expect(title.otherNames).toEqual(["LT", "Draft"]);
        expect(title.dates.endYear).toBeUndefined();
        expect(title.goofs[0].isSpoiler).toBe(true);
        expect(graphql.mock.calls[0][0]).toMatch(/goofs[^}]+isSpoiler/u);
    });

    it("links episodes to their series, preserving season zero and omitting unknown numbers", async () => {
        const api = mockTitle({
            series: {
                series: { id: "tt1234", titleText: { text: "Example show" } },
                displayableEpisodeNumber: {
                    displayableSeason: { text: "0" },
                    episodeNumber: { text: "Special" },
                },
            },
        });
        const resolver = new IMDBTitleDetailsResolver(url);
        const details = await resolver.getDetails({ select: { episode: true } });
        expect(details.episode).toEqual({
            seriesName: "Example show",
            seriesSource: {
                sourceId: "tt1234",
                sourceUrl: "https://www.imdb.com/title/tt1234/",
                sourceType: Source.IMDB,
            },
            seasonNumber: 0,
            episodeNumber: undefined,
        });
        expect(api.mock.calls[0][0]).toContain("displayableEpisodeNumber");
        api.mockResolvedValueOnce({ title: { id, series: null } });
        expect((await resolver.getDetails({ select: { episode: true } })).episode).toBeUndefined();
    });

    it("keeps each box office figure in its reported currency", async () => {
        mockTitle({
            productionBudget: { budget: { amount: 500, currency: "EUR" } },
            openingWeekendGross: { gross: { total: { amount: 250, currency: "GBP" } } },
            rankedLifetimeGross: { total: { amount: 900, currency: "CAD" } },
            lifetimeGross: { total: { amount: 1400, currency: "USD" } },
        });
        const { boxOffice } = await new IMDBTitleDetailsResolver(url).getDetails({
            select: { boxOffice: true },
        });
        expect(boxOffice).toMatchObject({
            budget: 500,
            budgetCurrency: "EUR",
            opening: { amount: 250, currency: "GBP" },
            mainCountries: { amount: 900, currency: "CAD" },
            worldwide: 1400,
            worldwideCurrency: "USD",
        });
    });

    it("normalizes series and cast years even for sparse names and missing aliases", async () => {
        mockTitle({
            titleType: { id: "tvMiniSeries" },
            releaseYear: { year: 2022, endYear: 2023 },
            casts: {
                edges: [
                    null,
                    { node: null },
                    {
                        node: {
                            name: {
                                id: "nm1234567",
                                nameText: { text: "Actor" },
                                primaryImage: { url: "https://example.org/image.jpg" },
                            },
                            episodeCredits: {
                                total: 4,
                                yearRange: { year: 2019, endYear: 2021 },
                            },
                            characters: [null, { name: "Writer" }],
                        },
                    },
                ],
            },
        });
        const title = await new IMDBTitleDetailsResolver(url).getDetails();
        expect(title.mainType).toBe(TitleMainType.Series);
        expect(title.dates.isEnded).toBe(true);
        expect(title.dates.startDate).toEqual(new Date(2022, 0, 1));
        expect(title.casts).toHaveLength(1);
        expect(title.casts[0]).toMatchObject({
            name: "Actor",
            otherNames: [],
            source: { sourceUrl: "https://www.imdb.com/name/nm1234567/" },
            roles: [{ name: "Writer" }],
            thumbnailImageUrl: "https://example.org/image.jpg",
            episodeCredits: { startYear: 2022, endYear: 2022, totalEpisodes: 4 },
        });
    });

    it("retains valid images, awards, quotes and zero scores among missing fields", async () => {
        const image = { id: "rm1", url: "https://example.org/poster.jpg", width: 42, height: 60 };
        mockTitle({
            primaryImage: image,
            posterImages: { edges: [null, { node: image }] },
            awardNominations: {
                edges: [
                    {
                        node: {
                            award: { text: "Oscar", category: { text: "Best Picture" } },
                            isWinner: true,
                        },
                    },
                ],
            },
            metacritic: { metascore: { score: 0, reviewCount: 6 } },
            quotes: {
                edges: [
                    {
                        node: {
                            isSpoiler: true,
                            lines: [
                                null,
                                { characters: [null] },
                                {
                                    text: "Hello",
                                    characters: [{ character: "Guest", name: { id: "nm123" } }],
                                },
                            ],
                        },
                    },
                ],
            },
        });
        const title = await new IMDBTitleDetailsResolver(url).getDetails();
        expect(title.posterImage.url).toBe(image.url);
        expect(title.allImages).toHaveLength(1);
        expect(title.allImages[0].size).toEqual({ width: 42, height: 60 });
        expect(title.awards[0]).toMatchObject({
            awardTitle: "Oscar",
            details: "Best Picture",
            outcome: AwardOutcome.Winner,
        });
        expect(title.allRates[1]).toEqual({
            rate: 0,
            rateSource: Source.MetaCritics,
            votesCount: 6,
        });
        expect(title.quotes[0].isSpoiler).toBe(true);
        expect(title.quotes[0].lines).toHaveLength(1);
        expect(title.quotes[0].lines[0].characters[0].playerSource.sourceId).toBe("nm123");
    });

    it("uses a valid TV match, skips unusable trailers and forwards cancellation to both providers", async () => {
        const graphql = mockTitle();
        const tmdb = spyOn(client, "tmdbGetRequest")
            .mockResolvedValueOnce({ movie_results: [{}], tv_results: [null, { id: 12 }] })
            .mockResolvedValueOnce({
                results: [
                    null,
                    { site: "YouTube", type: "Trailer" },
                    { site: "YouTube", type: "Trailer", key: "bad?key" },
                    { site: "YouTube", type: "Teaser", key: "second" },
                    { site: "YouTube", type: "Teaser", key: "first" },
                ],
            });
        const options = { signal: new AbortController().signal, timeoutMs: 1234 };
        const title = await new IMDBTitleDetailsResolver(url).getDetails({
            ...options,
            tmdbReadAccessToken: " token ",
        });
        expect(graphql.mock.calls[0].slice(1)).toEqual([{ titleId: id }, options]);
        expect(tmdb.mock.calls).toEqual([
            [`/find/${id}`, "token", { external_source: "imdb_id" }, options],
            ["/tv/12/videos", "token", undefined, options],
        ]);
        expect(title.trailers.map((trailer) => trailer.sourceUrl)).toEqual([
            "https://www.youtube.com/watch?v=first",
            "https://www.youtube.com/watch?v=second",
        ]);
    });
});
