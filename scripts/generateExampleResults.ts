import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
    getPersonDetailsByFoundedPersonDetails,
    getTitleDetailsByFoundedTitleDetails,
    searchPersonByName,
    searchTitleByName,
} from "../src";

async function dumpExample(directory: string, filename: string, data: unknown) {
    const filePath = path.join(directory, filename);
    const temporary = `${filePath}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(data, null, 2), { flag: "wx" });
    await rename(temporary, filePath);
    console.log("wrote", filePath);
}

export async function generateExampleResults(directory: string, env: NodeJS.ProcessEnv) {
    const tmdbReadAccessToken = env.TMDB_READ_ACCESS_TOKEN?.trim() || env.TMDB_ACCESS_TOKEN?.trim();
    if (!tmdbReadAccessToken) {
        throw new Error("Set TMDB_READ_ACCESS_TOKEN before generating example results.");
    }
    const options = { tmdbReadAccessToken };
    const titles = await searchTitleByName("interstellar (2014)", options);
    const people = await searchPersonByName("jennifer lawrence", options);
    const title = titles.find((item) => item.source.sourceId === "tt0816692");
    const person = people.find((item) => item.source.sourceId === "nm2225369");
    if (!(title && person)) {
        throw new Error("The expected IMDb entries were missing from the search results.");
    }

    // Complete all provider requests before replacing any of the checked-in snapshots.
    const [movie, profile] = await Promise.all([
        getTitleDetailsByFoundedTitleDetails(title, options),
        getPersonDetailsByFoundedPersonDetails(person),
    ]);
    await mkdir(directory, { recursive: true });
    await dumpExample(directory, "interstellarTitleResults.json", movie);
    await dumpExample(directory, "interstellarTitleSearchResults.json", titles);
    await dumpExample(directory, "jenniferLawrencePersonResults.json", profile);
    // Keep the original filename for existing links.
    await dumpExample(directory, "jenniferLawrencePersonSerachResults.json", people);
}

if (require.main === module) {
    generateExampleResults(path.resolve("examples", "results"), process.env).catch(
        (error: unknown) => {
            console.error("failed to generate example data", error);
            process.exitCode = 1;
        }
    );
}
