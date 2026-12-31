import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import * as client from "../requestClient";
import { TMDBPersonSearchResolver } from "./TMDBPersonSearchResolver";

describe("tmdb person search resolver", () => {
    afterEach(() => mock.restore());

    it("maps tmdb person results to imdb-based people", async () => {
        const mockedTMDBGetRequest = spyOn(client, "tmdbGetRequest");
        mockedTMDBGetRequest
            .mockResolvedValueOnce({
                results: [
                    {
                        id: 1_223_786,
                        name: "Emilia Clarke",
                        profile_path: "/emilia.jpg",
                        popularity: 11,
                    },
                ],
            })
            .mockResolvedValueOnce({ imdb_id: "nm3592338" });

        const resolver = new TMDBPersonSearchResolver("emilia clarke", {
            tmdbReadAccessToken: "token",
        });
        const result = await resolver.getResult();

        expect(result).toHaveLength(1);
        expect(result[0].source.sourceId).toBe("nm3592338");
        expect(result[0].url).toBe("https://www.imdb.com/name/nm3592338/");
        expect(mockedTMDBGetRequest.mock.calls[0].slice(0, 3)).toEqual([
            "/search/person",
            "token",
            {
                query: "emilia clarke",
                page: 1,
            },
        ]);
    });
});
