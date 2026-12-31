import type { ITitleKey, TitleSelection } from "../interfaces";

const name = "titleText { text } originalTitleText { text }";
const aliases = "akas(last: 200) { edges { node { country { text } attributes { text } text } } }";
const release = "releaseYear { year endYear } releaseDate { month year day country { text } }";
const type = "titleType { id isEpisode isSeries }";
const rating = "ratingsSummary { aggregateRating voteCount }";
const credit = "category { text } name { id nameText { text } }";
const image = "caption { plainText } height width id type url names { nameText { text } id }";

// Only these fixed fields can reach the query. Several public properties depend
// on the same provider fields, and local metadata and TMDB trailers need none.
const fields: Record<ITitleKey, string[]> = {
    detailsLang: [],
    mainSource: [],
    allSources: [],
    name: [name],
    worldWideName: [name, aliases],
    otherNames: [aliases],
    titleYear: [release],
    genres: ["genres { genres { text } }"],
    directors: [
        `directors: credits(first: 200, filter: { categories: ["director"] }) {
            edges { node { ${credit} } }
        }`,
    ],
    writers: [
        `writers: credits(first: 200, filter: { categories: ["writer"] }) {
            edges { node { ${credit} } }
        }`,
    ],
    producers: [
        `producers: credits(first: 200, filter: { categories: ["producer"] }) {
            edges { node { ${credit} } }
        }`,
    ],
    mainRate: [rating],
    plot: ["plot { plotText { plainText } }"],
    casts: [
        release,
        `casts: credits(first: 200, filter: { categories: ["actor", "actress"] }) {
            edges {
                node {
                    ${credit}
                    ... on Cast {
                        characters { name }
                        name {
                            primaryImage { url }
                            akas(first: 100) { edges { node { text } } }
                        }
                        episodeCredits(first: 200) { total yearRange { year endYear } }
                    }
                }
            }
        }`,
    ],
    allRates: [rating, "metacritic { metascore { score reviewCount } }"],
    dates: [release, type],
    boxOffice: [
        "lifetimeGross(boxOfficeArea: WORLDWIDE) { total { currency amount } }",
        "openingWeekendGross(boxOfficeArea: WORLDWIDE) { gross { total { currency amount } } weekendEndDate }",
        "rankedLifetimeGross(boxOfficeArea: DOMESTIC) { total { currency amount } }",
        "productionBudget { budget { currency amount } }",
    ],
    productionCompanies: [
        `companyCredits(first: 200) {
            edges { node { category { text } company { companyText { text } } } }
        }`,
    ],
    taglines: ["taglines(first: 200) { edges { node { text } } }"],
    runtime: ["runtime { seconds displayableProperty { value { plainText } } }"],
    keywords: ["keywords(first: 200) { edges { node { text } } }"],
    awards: [
        `awardNominations(first: 300) {
            edges {
                node {
                    award { category { text } event { text } eventEditionId text year }
                    isWinner
                }
            }
        }`,
    ],
    awardsSummary: ["prestigiousAwardSummary { award { event { text } text } nominations wins }"],
    quotes: [
        `quotes(first: 200) {
            edges {
                node {
                    isSpoiler
                    lines {
                        characters { character name { id nameText { text } } }
                        stageDirection
                        text
                    }
                }
            }
        }`,
    ],
    goofs: [
        "goofs(first: 200) { edges { node { isSpoiler text { plainText } category { text } } } }",
    ],
    allImages: [
        `stillFrameImages: images(first: 200, filter: { types: ["still_frame"] }) {
            edges { node { ${image} } }
        }`,
        `posterImages: images(first: 200, filter: { types: ["poster"] }) {
            edges { node { ${image} } }
        }`,
    ],
    languages: ["spokenLanguages { spokenLanguages { text } }"],
    mainType: [type],
    posterImage: [`primaryImage { ${image} }`],
    countriesOfOrigin: ["countriesOfOrigin { countries { text } }"],
    allReleaseDates: [
        "releaseDates(first: 200) { edges { node { day month year country { text } } } }",
    ],
    ageCategoryTitle: ["certificate { rating }"],
    trailers: [],
};

const allFields = Object.keys(fields) as ITitleKey[];

export function selectedFields(select?: TitleSelection): ITitleKey[] {
    if (select === undefined) {
        return allFields;
    }
    if (!select || typeof select !== "object" || Array.isArray(select)) {
        throw new TypeError("select must be an object of title fields");
    }
    return allFields.filter((key) => Object.hasOwn(select, key) && select[key] === true);
}

export function buildTitleQuery(keys: ITitleKey[]) {
    const selections = new Set(keys.flatMap((key) => fields[key]));
    if (!selections.size) {
        return "";
    }
    return `query GetTitleDetails($titleId: ID!) {
        title(id: $titleId) {
            id
            ${[...selections].join("\n")}
        }
    }`;
}

export const titleDetailsQuery = buildTitleQuery(allFields);
