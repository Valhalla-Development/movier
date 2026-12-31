import { describe, expect, it, spyOn } from "bun:test";
import { TMDBTitleSearchResolver } from "./resolvers/TMDBTitleSearchResolver";
import { searchTitleByName } from "./titleSearcher";

describe("searchTitleByName", () => {
    it("throws and logs when tmdb token is missing", async () => {
        const errorSpy = spyOn(console, "error").mockImplementation(() => undefined);
        try {
            await expect(searchTitleByName("avatar")).rejects.toThrow(
                "TMDB Read Access Token is required for title search."
            );
            expect(errorSpy).toHaveBeenCalledTimes(1);
        } finally {
            errorSpy.mockRestore();
        }
    });

    it("uses tmdb resolver when token is provided", async () => {
        const getResult = spyOn(TMDBTitleSearchResolver.prototype, "getResult").mockResolvedValue(
            []
        );
        try {
            const result = await searchTitleByName("avatar", {
                tmdbReadAccessToken: "token",
            });
            expect(result).toHaveLength(0);
            expect(getResult).toHaveBeenCalledTimes(1);
        } finally {
            getResult.mockRestore();
        }
    });
});
