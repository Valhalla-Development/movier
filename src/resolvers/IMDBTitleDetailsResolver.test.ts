import { describe, expect, test } from "bun:test";
import type { IPersonDetails } from "../interfaces";
import { Genre, Language, Source, TitleMainType } from "../literals";
import { IMDBTitleDetailsResolver } from "./IMDBTitleDetailsResolver";

interface ITitleTestData {
    ageCategory?: string;
    allImagesMinLength?: number;
    allRatesMinLength?: number;
    allReleaseDatesMinLength?: number;
    awardsMinLength?: number;
    boxofficeBudget?: number;
    casts?: {
        minLength: number;
        tests: {
            index?: number | null;
            finderF?: (item: IPersonDetails) => boolean;
            name: string;
            sourceId?: string | null;
            rolesLength: number;
            firstRoleName: string;
            episodes?: number;
            startYear?: number;
            endYear?: number;
        }[];
    };
    dates?: {
        isEnded: boolean;
        startYear: number;
        startCountry: string;
        endYear: number;
    };
    directors?: {
        length: number;
        firstOneName: string;
        firstOneId: string;
    };
    emmys?: number;
    firstCountriesOfOrigin?: string;
    firstProductionCompanyName?: string | string[];
    firstTagline?: string;
    genres?: Genre[];
    goofsLength?: number;
    keywordsMinLength?: number;
    languages?: string[];
    mainCountriesSellMin?: number;
    mainRate?: {
        rate: number;
        minVotesCount: number;
    };
    mainType?: TitleMainType;
    metaScore?: number;
    minNominations?: number;
    name: string;
    onOfKeywords?: string;
    oscars?: number;
    otherNamesMinLength?: number;
    plotContains?: string;
    posterImageThumbnailsMinLength?: number;
    posterImageUrl?: string;
    postersMinLength?: number;
    producersMinLength?: number;
    productionCompaniesLength?: number;
    quotesLength?: number;
    runtimeSeconds?: number;
    runtimeTitle?: string;
    sourceId: string;
    sourcesMinLength?: number;
    spoilerQuotes?: number;
    stillFrameMinLength?: number;
    taglinesMinLength?: number;
    titleYear?: number;
    url: string;
    worldWideName?: string;
    worldWideSellMin?: number;
    writers?: {
        length: number;
        firstOneName: string;
        firstONeSourceId: string;
    };
}

const titlesToTest: ITitleTestData[] = [
    {
        url: "https://www.imdb.com/title/tt0499549/",
        name: "avatar",
        worldWideName: "avatar",
        sourceId: "tt0499549",
        titleYear: 2009,
        sourcesMinLength: 1,
        otherNamesMinLength: 10,
        genres: [Genre.Action, Genre.Adventure, Genre.Fantasy, Genre.SciFi],
        directors: {
            length: 1,
            firstOneName: "james cameron",
            firstOneId: "nm0000116",
        },
        writers: {
            length: 1,
            firstOneName: "james cameron",
            firstONeSourceId: "nm0000116",
        },
        mainType: TitleMainType.Movie,
        plotContains: "a paraplegic marine dispatched to the moon",
        casts: {
            minLength: 20,
            tests: [
                {
                    index: 0,
                    name: "sam worthington",
                    sourceId: "nm0941777",
                    rolesLength: 1,
                    firstRoleName: "jake sully",
                },
                {
                    index: null,
                    finderF: (item: IPersonDetails) => item.name.toLowerCase() === "kevin dorman",
                    name: "kevin dorman",
                    sourceId: null,
                    rolesLength: 2,
                    firstRoleName: "tractor operator",
                },
            ],
        },
        mainRate: {
            rate: 7.9,
            minVotesCount: 1_100_000,
        },
        metaScore: 83,
        producersMinLength: 8,
        allRatesMinLength: 1,
        dates: {
            isEnded: false,
            startYear: 2009,
            startCountry: "united states",
            endYear: 0,
        },
        allReleaseDatesMinLength: 1,
        ageCategory: "pg-13",
        languages: ["english", "spanish"],
        firstCountriesOfOrigin: "united states",
        posterImageUrl:
            "https://m.media-amazon.com/images/M/MV5BNjA3NGExZDktNDlhZC00NjYyLTgwNmUtZWUzMDYwMTZjZWUyXkEyXkFqcGdeQXVyMTU1MDM3NDk0.jpg",
        allImagesMinLength: 48,
        boxofficeBudget: 237_000_000,
        worldWideSellMin: 2_847_379_794,
        mainCountriesSellMin: 760_507_625,
        firstProductionCompanyName: ["twentieth century fox", "20th century fox"],
        productionCompaniesLength: 3,
        taglinesMinLength: 1,
        firstTagline: "enter the world",
        runtimeTitle: "2h 42m",
        runtimeSeconds: 9720,
        keywordsMinLength: 5,
        onOfKeywords: "spiritualism",
        postersMinLength: 17,
        stillFrameMinLength: 48,
        awardsMinLength: 200,
        oscars: 3,
        minNominations: 5,
        quotesLength: 111,
        spoilerQuotes: 0,
        goofsLength: 60,
    },
    {
        url: "https://www.imdb.com/title/tt0944947/",
        name: "game of thrones",
        worldWideName: "game of thrones",
        sourceId: "tt0944947",
        titleYear: 2011,
        sourcesMinLength: 1,
        otherNamesMinLength: 30,
        genres: [Genre.Drama, Genre.Fantasy],
        directors: {
            length: 19,
            firstOneName: "david nutter",
            firstOneId: "nm0638354",
        },
        writers: {
            length: 9,
            firstOneName: "david benioff",
            firstONeSourceId: "nm1125275",
        },
        mainType: TitleMainType.Series,
        plotContains: "westeros",
        casts: {
            minLength: 50,
            tests: [
                {
                    index: 0,
                    name: "peter dinklage",
                    sourceId: "nm0227759",
                    rolesLength: 1,
                    firstRoleName: "tyrion lannister",
                    episodes: 67,
                    startYear: 2011,
                    endYear: 2019,
                },
                {
                    index: 5,
                    name: "maisie williams",
                    sourceId: "nm3586035",
                    rolesLength: 1,
                    firstRoleName: "arya stark",
                },
            ],
        },
        mainRate: {
            rate: 9.2,
            minVotesCount: 1_967_333,
        },
        producersMinLength: 8,
        allRatesMinLength: 1,
        dates: {
            isEnded: true,
            startYear: 2011,
            startCountry: "united states",
            endYear: 0,
        },
        allReleaseDatesMinLength: 20,
        ageCategory: "tv-ma",
        languages: ["english"],
        firstCountriesOfOrigin: "united states",
        // till here
        posterImageUrl:
            "https://m.media-amazon.com/images/M/MV5BYTRiNDQwYzAtMzVlZS00NTI5LWJjYjUtMzkwNTUzMWMxZTllXkEyXkFqcGdeQXVyNDIzMzcwNjc@.jpg",
        allImagesMinLength: 48,
        boxofficeBudget: 0,
        worldWideSellMin: 0,
        mainCountriesSellMin: 0,
        // HBO Entertainment is now the first production company listed on IMDb.
        firstProductionCompanyName: "hbo entertainment",
        productionCompaniesLength: 5,
        taglinesMinLength: 5,
        firstTagline: "winter is coming.",
        runtimeTitle: "1h",
        runtimeSeconds: 3300,
        keywordsMinLength: 5,
        onOfKeywords: "dragon",
        postersMinLength: 48,
        stillFrameMinLength: 48,
        awardsMinLength: 200,
        emmys: 59,
        minNominations: 101,
        quotesLength: 36,
        spoilerQuotes: 1,
        goofsLength: 0,
    },
    {
        url: "https://www.imdb.com/title/tt14544192/",
        name: "bo burnham: inside",
        mainType: TitleMainType.TVSpecial,
        sourceId: "tt14544192",
    },
    {
        url: "https://www.imdb.com/title/tt0000041/",
        sourceId: "tt0000041",
        name: "bataille de neige",
        genres: [Genre.Documentary, Genre.Comedy, Genre.Short],
    },
];

describe.skipIf(process.env.MOVIER_LIVE_TESTS !== "1")("imdb title details resolver", () => {
    test("reads parent series and numbering for a selected episode", async () => {
        const resolver = new IMDBTitleDetailsResolver("https://www.imdb.com/title/tt1480055/");
        const result = await resolver.getDetails({ select: { mainType: true, episode: true } });
        expect(result.mainType).toBe(TitleMainType.SeriesEpisode);
        expect(result.episode).toMatchObject({
            seriesSource: { sourceId: "tt0944947" },
            seasonNumber: 1,
            episodeNumber: 1,
        });
    }, 20_000);

    for (const testData of titlesToTest) {
        test(
            `check ${testData.name} (${testData.sourceId})`,
            async () => {
                const resolver = new IMDBTitleDetailsResolver(testData.url);
                const result = await resolver.getDetails();
                expect(result).not.toBe(undefined);
                if (!result) {
                    return;
                }
                expect(result.detailsLang).toBe(Language.English);
                expect(result.mainSource.sourceId).toBe(testData.sourceId);
                expect(result.mainSource.sourceType).toBe(Source.IMDB);
                expect(result.mainSource.sourceUrl).toBe(testData.url);
                if (testData.sourcesMinLength !== undefined) {
                    expect(result.allSources.length).toBeGreaterThanOrEqual(
                        testData.sourcesMinLength
                    );
                }
                expect(result.name.toLowerCase()).toBe(testData.name);

                if (testData.worldWideName !== undefined) {
                    expect(result.worldWideName.toLowerCase()).toBe(testData.worldWideName);
                }
                if (testData.otherNamesMinLength !== undefined) {
                    expect(result.otherNames.length).toBeGreaterThan(testData.otherNamesMinLength);
                }
                if (testData.titleYear !== undefined) {
                    expect(result.titleYear).toBe(testData.titleYear);
                }
                if (testData.genres !== undefined) {
                    for (const item of testData.genres) {
                        expect(result.genres).toContain(item);
                    }
                }
                if (testData.directors !== undefined) {
                    expect(result.directors.length).toBeGreaterThanOrEqual(
                        testData.directors.length
                    );
                    const [director] = result.directors;
                    expect(director.name.toLowerCase()).toBe(testData.directors.firstOneName);
                    expect(director.source?.sourceId).toBe(testData.directors.firstOneId);
                }

                if (testData.writers !== undefined) {
                    expect(result.writers.length).toBeGreaterThanOrEqual(testData.writers.length);
                    const writer = result.writers.find(
                        (w) => w.name.toLowerCase() === testData.writers?.firstOneName
                    );
                    expect(writer).not.toBeUndefined();
                    expect(writer?.source?.sourceId).toBe(testData.writers.firstONeSourceId);
                }
                if (testData.mainType !== undefined) {
                    expect(result.mainType).toBe(testData.mainType);
                }
                if (testData.plotContains !== undefined) {
                    expect(result.plot.toLowerCase()).toContain(testData.plotContains);
                }
                if (testData.casts !== undefined) {
                    expect(result.casts.length).toBeGreaterThan(testData.casts.minLength);
                    for (const castData of testData.casts.tests) {
                        const cast = castData.finderF
                            ? result.casts.find(castData.finderF)
                            : result.casts[castData.index || 0];
                        expect(cast).not.toBe(undefined);
                        if (!cast) {
                            return;
                        }
                        expect(cast.name.toLowerCase()).toBe(castData.name);
                        if (castData.sourceId) {
                            expect(cast.source?.sourceId).toBe(castData.sourceId);
                        }
                        expect(cast.roles.length).toBe(castData.rolesLength);
                        expect(cast.roles[0].name.toLowerCase()).toBe(castData.firstRoleName);
                        if (castData.episodes) {
                            expect(cast.episodeCredits?.totalEpisodes).toBeGreaterThanOrEqual(
                                castData.episodes
                            );
                            expect(cast.episodeCredits?.startYear).toBe(castData.startYear);
                            expect(cast.episodeCredits?.endYear).toBe(castData.endYear);
                        }
                    }
                }

                if (testData.mainRate !== undefined) {
                    const { mainRate } = result;
                    expect(mainRate.rate).toBeGreaterThanOrEqual(testData.mainRate.rate - 0.2);
                    expect(mainRate.rate).toBeLessThanOrEqual(testData.mainRate.rate + 0.2);
                    expect(mainRate.votesCount).toBeGreaterThan(testData.mainRate.minVotesCount);
                    expect(mainRate.rateSource).toBe(Source.IMDB);
                }

                if (testData.metaScore !== undefined) {
                    const metaRate =
                        result.allRates.find((i) => i.rateSource === Source.MetaCritics)?.rate ?? 0;
                    expect(metaRate).toBeGreaterThanOrEqual(testData.metaScore - 3);
                    expect(metaRate).toBeLessThanOrEqual(testData.metaScore + 3);
                }
                if (testData.producersMinLength !== undefined) {
                    expect(result.producers.length).toBeGreaterThanOrEqual(
                        testData.producersMinLength
                    );
                }
                if (testData.allRatesMinLength !== undefined) {
                    expect(result.allRates.length).toBeGreaterThanOrEqual(
                        testData.allRatesMinLength
                    );
                }
                if (testData.dates !== undefined) {
                    expect(result.dates.isEnded).toBe(testData.dates.isEnded);
                    expect(result.dates.startYear).toBe(testData.dates.startYear);
                    expect(result.dates.startDate.getFullYear()).toBe(testData.dates.startYear);
                    if (testData.dates.endYear) {
                        expect(result.dates.endYear).toBe(testData.dates.endYear);
                    }
                    expect(result.dates.startCountry.toLocaleLowerCase()).toBe(
                        testData.dates.startCountry
                    );
                }
                if (testData.allReleaseDatesMinLength !== undefined) {
                    expect(result.allReleaseDates.length).toBeGreaterThanOrEqual(
                        testData.allReleaseDatesMinLength
                    );
                }

                if (testData.ageCategory !== undefined) {
                    expect(result.ageCategoryTitle.toLowerCase()).toBe(testData.ageCategory);
                }
                if (testData.languages !== undefined) {
                    for (const [i, language] of testData.languages.entries()) {
                        expect(result.languages[i].toLocaleLowerCase()).toBe(language);
                    }
                }
                if (testData.firstCountriesOfOrigin !== undefined) {
                    expect(result.countriesOfOrigin[0].toLocaleLowerCase()).toBe(
                        testData.firstCountriesOfOrigin
                    );
                }
                if (testData.posterImageUrl !== undefined) {
                    expect(result.posterImage.url).toContain(".jpg");
                }
                if (testData.allImagesMinLength !== undefined) {
                    expect(result.allImages.length).toBeGreaterThanOrEqual(
                        testData.allImagesMinLength
                    );
                }

                if (testData.boxofficeBudget) {
                    expect(result.boxOffice?.budget).toBe(testData.boxofficeBudget);
                    if (testData.worldWideSellMin !== undefined) {
                        expect(result.boxOffice?.worldwide).toBeGreaterThanOrEqual(
                            testData.worldWideSellMin
                        );
                    }
                    if (testData.mainCountriesSellMin !== undefined) {
                        expect(result.boxOffice?.mainCountries.amount).toBeGreaterThanOrEqual(
                            testData.mainCountriesSellMin
                        );
                    }
                }

                if (testData.firstProductionCompanyName !== undefined) {
                    const expectedNames = Array.isArray(testData.firstProductionCompanyName)
                        ? testData.firstProductionCompanyName
                        : [testData.firstProductionCompanyName];
                    const normalizedExpected = expectedNames.map((name) => name.toLowerCase());
                    const normalizedActual = result.productionCompanies.map((company) =>
                        company.name.toLowerCase()
                    );
                    expect(normalizedActual.some((name) => normalizedExpected.includes(name))).toBe(
                        true
                    );
                }
                if (testData.productionCompaniesLength !== undefined) {
                    expect(result.productionCompanies.length).toBeGreaterThanOrEqual(
                        testData.productionCompaniesLength
                    );
                }

                if (testData.taglinesMinLength !== undefined) {
                    expect(result.taglines.length).toBeGreaterThanOrEqual(
                        testData.taglinesMinLength
                    );
                }
                if (testData.firstTagline !== undefined) {
                    expect(result.taglines.map((t) => t.toLocaleLowerCase())).toContain(
                        testData.firstTagline
                    );
                }
                if (testData.runtimeTitle !== undefined) {
                    expect(result.runtime.title.toLowerCase()).toBe(testData.runtimeTitle);
                }
                if (testData.runtimeSeconds !== undefined) {
                    expect(result.runtime.seconds).toBeGreaterThanOrEqual(testData.runtimeSeconds);
                }

                if (testData.keywordsMinLength !== undefined) {
                    expect(result.keywords.length).toBeGreaterThanOrEqual(
                        testData.keywordsMinLength
                    );
                }
                if (testData.onOfKeywords !== undefined) {
                    expect(
                        result.keywords.map((i) => i.toLowerCase()).includes(testData.onOfKeywords)
                    ).toBe(true);
                }

                // posters & still frame images length
                if (testData.postersMinLength !== undefined) {
                    expect(
                        result.allImages.filter((i) => i.type === "poster" && !!i.url).length
                    ).toBeGreaterThanOrEqual(testData.postersMinLength);
                }

                if (testData.stillFrameMinLength !== undefined) {
                    expect(
                        result.allImages.filter((i) => i.type === "still_frame" && !!i.url).length
                    ).toBeGreaterThanOrEqual(testData.stillFrameMinLength);
                }

                if (testData.awardsMinLength !== undefined) {
                    expect(result.awards.length).toBeGreaterThan(testData.awardsMinLength);
                }
                if (testData.oscars !== undefined) {
                    expect(result.awardsSummary.wins).toBeGreaterThanOrEqual(testData.oscars);
                }
                if (testData.emmys !== undefined) {
                    expect(result.awardsSummary.wins).toBeGreaterThanOrEqual(testData.emmys);
                }
                if (testData.minNominations !== undefined) {
                    expect(result.awardsSummary.totalNominations).toBeGreaterThan(
                        testData.minNominations
                    );
                }
                if (testData.quotesLength !== undefined) {
                    expect(result.quotes.length).toBeGreaterThanOrEqual(testData.quotesLength);
                }
                if (testData.spoilerQuotes !== undefined) {
                    expect(result.quotes.filter((i) => i.isSpoiler).length).toBeGreaterThanOrEqual(
                        testData.spoilerQuotes
                    );

                    for (const quote of result.quotes) {
                        expect(quote.lines.length).toBeGreaterThan(0);
                        for (const line of quote.lines) {
                            expect(line.characters.length).toBeGreaterThan(0);
                            expect(
                                line.line?.length ?? line.stageDirection?.length ?? 0
                            ).toBeGreaterThan(0);
                        }
                    }
                }
                if (testData.goofsLength !== undefined) {
                    expect(result.goofs.length).toBeGreaterThanOrEqual(testData.goofsLength);

                    for (const goof of result.goofs) {
                        expect(goof.details.length).toBeGreaterThan(0);
                        expect(goof.groupName.length).toBeGreaterThan(0);
                    }
                }
            },
            200 * 1000
        );
    }
});
