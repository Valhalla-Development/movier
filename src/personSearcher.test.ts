import { describe, expect, it, spyOn } from "bun:test";
import { searchPersonByName } from "./personSearcher";
import { TMDBPersonSearchResolver } from "./resolvers/TMDBPersonSearchResolver";

describe("searchPersonByName", () => {
    it("throws and logs when tmdb token is missing", async () => {
        const errorSpy = spyOn(console, "error").mockImplementation(() => undefined);
        try {
            await expect(searchPersonByName("emilia clarke")).rejects.toThrow(
                "TMDB Read Access Token is required for person search."
            );
            expect(errorSpy).toHaveBeenCalledTimes(1);
        } finally {
            errorSpy.mockRestore();
        }
    });

    it("uses tmdb resolver when token is provided", async () => {
        const getResult = spyOn(TMDBPersonSearchResolver.prototype, "getResult").mockResolvedValue(
            []
        );
        try {
            const result = await searchPersonByName("emilia clarke", {
                tmdbReadAccessToken: "token",
            });
            expect(result).toHaveLength(0);
            expect(getResult).toHaveBeenCalledTimes(1);
        } finally {
            getResult.mockRestore();
        }
    });
});
