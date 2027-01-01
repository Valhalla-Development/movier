import { afterEach, expect, expectTypeOf, mock, spyOn, test } from "bun:test";
import { parse } from "graphql";
import { buildPersonQuery, selectedPersonFields } from "../gql/personDetailsQuery";
import type { IPerson } from "../index";
import { getPersonDetailsByIMDBId, getPersonDetailsByName } from "../index";
import * as client from "../requestClient";

const person = {
    id: "nm001",
    nameText: { text: "Example" },
    birthDate: { dateComponents: { year: 1981, month: 12, day: 11 } },
};
const id = "nm001";

afterEach(() => mock.restore());

test("reads a profile summary without fetching credits, HTML or images", async () => {
    const api = spyOn(client, "graphqlRequest").mockResolvedValue({ name: person });
    const page = spyOn(client, "getRequest").mockRejectedValue(
        new Error("Unexpected page request")
    );
    const summary = await getPersonDetailsByIMDBId(id, {
        select: { name: true, birthDate: true, allImages: false },
    });
    expect(summary).toEqual({ name: "Example", birthDate: new Date(1981, 11, 11) });
    expectTypeOf<keyof typeof summary>().toEqualTypeOf<"name" | "birthDate">();
    expectTypeOf(summary).toMatchTypeOf<Pick<IPerson, "name" | "birthDate">>();
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0]).not.toMatch(/credits|primaryImage|bio/u);
    expect(page).not.toHaveBeenCalled();
});

test("source-only selections need no IMDb request, including after a search", async () => {
    const api = spyOn(client, "graphqlRequest").mockResolvedValue({ name: person });
    const page = spyOn(client, "getRequest").mockRejectedValue(
        new Error("Unexpected page request")
    );
    const tmdb = spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ results: [{ id: 42, name: "Person" }] })
        .mockResolvedValueOnce({ imdb_id: id });
    expect(await getPersonDetailsByIMDBId(id, { select: {} })).toEqual({});
    const result = await getPersonDetailsByName("Person", {
        tmdbReadAccessToken: "fixture",
        select: { mainSource: true },
    });
    expectTypeOf<keyof typeof result>().toEqualTypeOf<"mainSource">();
    expect(result.mainSource.sourceId).toBe(id);
    expect(tmdb).toHaveBeenCalledTimes(2);
    expect(api).not.toHaveBeenCalled();
    expect(page).not.toHaveBeenCalled();
});

test("recovers missing selected values from the main page without a gallery request", async () => {
    spyOn(client, "graphqlRequest").mockResolvedValue({ name: { id, nameText: person.nameText } });
    const page = spyOn(client, "getRequest").mockResolvedValue({
        data: `<script id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps: { aboveTheFold: person } } })}</script>`,
        status: 200,
    });
    const result = await getPersonDetailsByIMDBId(id, { select: { birthDate: true } });
    expect(result).toEqual({ birthDate: new Date(1981, 11, 11) });
    expect(page).toHaveBeenCalledTimes(1);
    expect(page.mock.calls[0][0]).toBe("https://www.imdb.com/name/nm001/");
});

test("validates each person field and avoids duplicate credit queries", () => {
    for (const key of selectedPersonFields()) {
        const query = buildPersonQuery([key]);
        if (key === "mainSource" || key === "detailsLang") {
            expect(query).toBe("");
        } else {
            expect(parse(query).definitions).toHaveLength(1);
        }
    }
    expect(buildPersonQuery(["filmography", "knownFor"]).match(/credits\(/gu)).toHaveLength(1);
});
