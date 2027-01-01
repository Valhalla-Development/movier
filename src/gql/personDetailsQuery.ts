import type { IPerson, PersonSelection } from "../interfaces";
import { selectedKeys } from "../utils/selection";

const profileImage = "primaryImage { url width height caption { plainText } }";
const credits = `credits(
    first: 5000
    filter: { excludeCategories: ["self", "archive_footage"] }
) {
    edges {
        node {
            title {
                id
                titleType { id }
                titleText { text }
                originalTitleText { text }
                ${profileImage}
                releaseYear { year endYear }
                productionStatus { currentProductionStage { id } }
            }
            category { text }
            ... on Cast {
                characters { name }
                episodeCredits(last: 1000) { yearRange { endYear year } }
            }
        }
    }
}`;

const fields: Record<keyof IPerson, string> = {
    detailsLang: "",
    mainSource: "",
    name: "nameText { text }",
    miniBio: "bio { text { plainText } }",
    knownFor: credits,
    filmography: credits,
    profileImage,
    allImages: "",
    personalDetails:
        "age { text } deathCause { text } height { measurement { value } } nickNames { text }",
    birthDate: "birthDate { dateComponents { day month year } }",
    birthPlace: "birthLocation { text }",
    deathDate: "deathDate { dateComponents { day month year } }",
    deathPlace: "deathLocation { text }",
};

const allFields = Object.keys(fields) as (keyof IPerson)[];

export function selectedPersonFields(select?: PersonSelection) {
    return selectedKeys(allFields, select);
}

export function buildPersonQuery(keys: (keyof IPerson)[]) {
    if (keys.every((key) => key === "mainSource" || key === "detailsLang")) {
        return "";
    }
    // A name verifies identity even when the caller requests only the gallery.
    const selections = new Set([fields.name, ...keys.map((key) => fields[key]).filter(Boolean)]);
    return `query PersonDetails($id: ID!) {
        name(id: $id) { id
            ${[...selections].join("\n")}
        }
    }`;
}

export const personDetailsQuery = buildPersonQuery(allFields);
