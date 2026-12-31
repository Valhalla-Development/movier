import { describe, expect, it } from "bun:test";
import dayjs from "dayjs";
import type { IPerson } from "../interfaces";
import { IMDBPersonDetailsResolver } from "./IMDBPersonDetailsResolver";

interface TestDataType {
    allImagesCount?: number;
    birthDate?: string;
    birthPlace?: string;
    deathDate?: string;
    deathPlace?: string;
    filmographyData: object;
    knownFormFirstItemDetails: {
        name: string | string[];
        role: string;
        startYear: number;
        endYear?: number;
    };
    name: string;
    personalDetails: object;
    url: string;
}

const dataToTest: TestDataType[] = [
    {
        name: "Marlon Brando",
        url: "https://www.imdb.com/name/nm0000008",
        birthDate: "1924-04-03",
        birthPlace: "Omaha, Nebraska, USA",
        deathDate: "2004-07-01",
        deathPlace: "Westwood, Los Angeles, California, USA",
        filmographyData: {
            actor: 46,
            director: 1,
            cinematographer: 1,
            soundtrack: 5,
            producer: 1,
            thanks: 9,
        },
        knownFormFirstItemDetails: {
            name: "Apocalypse Now",
            role: "Colonel Kurtz",
            startYear: 1979,
        },
        personalDetails: {
            spouse: ["Tarita", "nm0850454"],
            children: ["Christian Brando", "nm0113598"],
            parents: ["Marlon Brando Sr. Dorothy Julia Brando (Pennebaker)"],
            relatives: ["Brando"],
        },
    },
    {
        name: "Jake Gyllenhaal",
        url: "https://www.imdb.com/name/nm0350453/",
        birthDate: "1980-12-19",
        birthPlace: "Los Angeles, California, USA",
        filmographyData: {
            actor: 60,
            soundtrack: 4,
            producer: 14,
            thanks: 7,
        },
        knownFormFirstItemDetails: {
            name: "Nightcrawler",
            role: "Louis Bloom",
            startYear: 2014,
        },
        personalDetails: {
            parents: ["Naomi Foner", "nm0284524"],
            relatives: ["Maggie Gyllenhaal"],
        },
    },
    {
        name: "Emilia Clarke",
        url: "https://www.imdb.com/name/nm3592338",
        birthDate: "1986-10-23",
        birthPlace: "London, England, UK",
        filmographyData: {
            actress: 24,
            soundtrack: 3,
            producer: 1,
        },
        knownFormFirstItemDetails: {
            name: "Game of Thrones",
            role: "Daenerys Targaryen",
            startYear: 2011,
            endYear: 2019,
        },
        personalDetails: {
            parents: ["Jenny Clarke Rick Clarke"],
        },
    },
];

describe.skipIf(process.env.MOVIER_LIVE_TESTS !== "1")("test imdb name details resolver", () => {
    for (const testData of dataToTest) {
        it(
            `check ${testData.name} details`,
            async () => {
                const resolver = new IMDBPersonDetailsResolver(testData.url);
                const nameDetails = (await resolver.getDetails()) as IPerson;
                expect(typeof nameDetails === "object").toBe(true);
                expect(nameDetails.name).toBe(testData.name);
                if (testData.birthDate) {
                    expect(nameDetails.birthDate).toBeInstanceOf(Date);
                    expect(dayjs(nameDetails.birthDate).format("YYYY-MM-DD")).toBe(
                        testData.birthDate
                    );
                }
                if (testData.deathDate) {
                    expect(nameDetails.deathDate).toBeInstanceOf(Date);
                    expect(dayjs(nameDetails.deathDate).format("YYYY-MM-DD")).toBe(
                        testData.deathDate
                    );
                }
                if (testData.birthPlace) {
                    expect(nameDetails.birthPlace).toContain(testData.birthPlace);
                }
                if (testData.deathPlace) {
                    expect(nameDetails.deathPlace).toContain(testData.deathPlace);
                }

                const filmoGraphyData = testData.filmographyData;
                for (const category of Object.keys(filmoGraphyData)) {
                    const result = nameDetails.filmography.filter((i) => i.category === category);
                    expect(result.length).toBeGreaterThanOrEqual(
                        filmoGraphyData[category as keyof typeof filmoGraphyData]
                    );
                    for (const dataOfCategory of result) {
                        expect(typeof dataOfCategory.startYear).toBe("number");
                        if (
                            ["actor", "actress"].includes(dataOfCategory.category) &&
                            dataOfCategory.productionStatus.length === 0
                        ) {
                            expect(dataOfCategory.startYear).not.toBe(0);
                        }
                        expect(dataOfCategory.name.length).toBeGreaterThanOrEqual(1);
                    }
                }
                expect(Array.isArray(nameDetails.allImages)).toBe(true);
                if (typeof testData.allImagesCount === "number") {
                    expect(nameDetails.allImages.length).toBeGreaterThanOrEqual(
                        testData.allImagesCount
                    );
                }
                for (const image of nameDetails.allImages) {
                    expect(image.url.length).toBeGreaterThan(1);
                }
                expect(nameDetails.profileImage?.url.length).toBeGreaterThan(1);
                expect(nameDetails.knownFor.length).toBeGreaterThan(0);
                for (const film of nameDetails.knownFor) {
                    expect(film.name.length).toBeGreaterThanOrEqual(1);
                    expect(typeof film.posterImage.url).toBe("string");
                    expect(film.role.length).toBeGreaterThan(0);
                    expect(film.startYear).toBeGreaterThan(0);
                }
                expect(nameDetails.miniBio.length).toBeGreaterThan(0);
                expect(nameDetails.miniBio[0].length).toBeGreaterThan(20);
                expect(nameDetails.personalDetails.length).toBeGreaterThanOrEqual(
                    Object.keys(testData.personalDetails).length
                );
            },
            200 * 1000
        );
    }
});
