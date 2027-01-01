import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { ImageType, TitleMainType } from "../literals";
import { getPersonDetailsByIMDBId, getPersonDetailsByUrl } from "../personDetailGetter";
import * as client from "../requestClient";
import { IMDBPersonDetailsResolver } from "./IMDBPersonDetailsResolver";

const id = "nm1234567";
const url = `https://www.imdb.com/name/${id}/`;
const nameText = { text: "Example Person" };
const series = {
    id: "tt7654321",
    originalTitleText: { text: "Example Series" },
    titleType: { id: "tvMiniSeries" },
    releaseYear: { year: 2010, endYear: 2018 },
};

function nextData(pageProps: object) {
    const payload = JSON.stringify({ props: { pageProps } });
    return `<script type="application/json" id="__NEXT_DATA__">${payload}</script>`;
}

function pages(main = "", media = "") {
    return spyOn(client, "getRequest").mockImplementation((path) =>
        Promise.resolve({ status: 200, data: path.endsWith("/mediaindex") ? media : main })
    );
}

describe("IMDb person details", () => {
    afterEach(() => mock.restore());

    it("distinguishes roles, series and individual appearances when HTML is unavailable", async () => {
        spyOn(client, "getRequest").mockRejectedValue(new Error("Page unavailable"));
        spyOn(client, "graphqlRequest").mockResolvedValue({
            name: {
                id,
                nameText,
                credits: {
                    edges: [
                        null,
                        { node: null },
                        { node: { title: { ...series, id: "invalid" } } },
                        {
                            node: {
                                title: series,
                                category: { text: "Actor" },
                                characters: [null, { name: "Guest" }, { name: " " }],
                                episodeCredits: { yearRange: { year: 2012 } },
                            },
                        },
                        { node: { title: series, category: { text: "Producer" } } },
                        {
                            node: {
                                title: {
                                    id: "tt0000102",
                                    titleText: { text: "Episode" },
                                    titleType: { id: "tvEpisode" },
                                },
                                category: { text: "Director" },
                            },
                        },
                    ],
                },
            },
        });
        const person = await getPersonDetailsByIMDBId(id);
        expect(person.filmography).toHaveLength(3);
        expect(person.filmography[0]).toMatchObject({
            category: "actor",
            name: "Example Series",
            type: TitleMainType.Series,
            roles: ["Guest"],
            startYear: 2012,
            endYear: 2012,
        });
        expect(person.filmography[1]).toMatchObject({
            category: "producer",
            startYear: 2010,
            endYear: 2018,
        });
        expect(person.filmography[2].type).toBe(TitleMainType.SeriesEpisode);
        expect(person.knownFor).toHaveLength(2);
        expect(person.knownFor[0].role).toBe("Guest");
        expect(person.knownFor[1].role).toBe("director");
        expect(person.profileImage).toBeUndefined();
        expect(person.allImages).toEqual([]);
    });

    it("keeps nicknames separate from measurements and rejects impossible dates", async () => {
        pages(
            nextData({
                aboveTheFold: { birthDate: { dateComponents: { year: 2000, month: 2, day: 29 } } },
            })
        );
        spyOn(client, "graphqlRequest").mockResolvedValue({
            name: {
                id,
                nameText,
                bio: { text: { plainText: "First.\r\n   \r\nSecond. " } },
                height: { measurement: { value: 175.26 } },
                nickNames: [{ text: "One" }, { text: "" }, { text: "Two" }],
                birthDate: { dateComponents: { year: 2000 } },
                deathDate: { dateComponents: { year: 2023, month: 2, day: 29 } },
            },
        });
        const person = await getPersonDetailsByUrl(url);
        expect(person.personalDetails).toEqual([
            { title: "height", details: "175.26", relatedSources: [] },
            { title: "nickNames", details: "One,Two", relatedSources: [] },
        ]);
        expect(person.birthDate).toEqual(new Date(2000, 1, 29));
        expect(person.deathDate).toBeUndefined();
        expect(person.miniBio).toEqual(["First.", "Second."]);
    });

    it("uses structured page data when the API fails and deduplicates media", async () => {
        spyOn(client, "graphqlRequest").mockRejectedValue(new Error("No API"));
        const image = { url: "https://example.com/image.jpg", width: 100, height: 150 };
        const gallery = { edges: [null, { node: null }, { node: image }, { node: image }] };
        pages(
            nextData({
                aboveTheFold: {
                    nameText,
                    bio: { text: { plainText: "From the page" } },
                    primaryImage: image,
                },
                mainColumnData: {
                    birthLocation: { text: " City " },
                    knownFor: {
                        edges: [
                            {
                                node: {
                                    title: series,
                                    summary: {
                                        yearRange: { year: 2011, endYear: 2013 },
                                        principalCharacters: [{ name: "Lead" }],
                                    },
                                },
                            },
                        ],
                    },
                },
            }),
            nextData({ contentData: { data: { name: { all_images: gallery } } } })
        );
        const person = await getPersonDetailsByUrl(url);
        expect(person.name).toBe(nameText.text);
        expect(person.birthPlace).toBe("City");
        expect(person.miniBio).toEqual(["From the page"]);
        expect(person.profileImage).toMatchObject({ type: ImageType.ProfileImage, url: image.url });
        expect(person.allImages).toHaveLength(1);
        expect(person.allImages[0].size).toEqual({ width: 100, height: 150 });
        expect(person.knownFor[0]).toMatchObject({
            name: "Example Series",
            role: "Lead",
            startYear: 2011,
            endYear: 2013,
            source: { sourceId: series.id },
        });
    });

    it("falls back to valid HTML cards and photos if structured data is malformed", async () => {
        spyOn(client, "graphqlRequest").mockResolvedValue({ name: { id, nameText } });
        pages(
            `<script id="__NEXT_DATA__">{</script>
            <section data-testid="nm_flmg_kwn_for">
              <div class="ipc-list-card--span"></div>
              <div class="ipc-list-card--span">
                <a class="ipc-lockup-overlay" href="/title/${series.id}/?ref_=link"></a>
                <span class="ipc-primary-image-list-card__title">Show &amp; Tell</span>
                <div class="ipc-primary-image-list-card__content-mid-bottom">
                  <span class="ipc-primary-image-list-card__secondary-text">Lead</span>
                </div>
                <div class="ipc-primary-image-list-card__content-bottom">
                  <span class="ipc-primary-image-list-card__secondary-text">2011–2013 • 4 episodes</span>
                </div>
              </div>
            </section>`,
            `<div class="image-item-wrapper"><img class="ipc-image"></div>
            <div class="image-item-wrapper"><img class="ipc-image" data-src="https://example.com/p._V1_X100.jpg"></div>`
        );
        const person = await getPersonDetailsByIMDBId(id);
        expect(person.knownFor).toHaveLength(1);
        expect(person.knownFor[0]).toMatchObject({
            name: "Show & Tell",
            role: "Lead",
            startYear: 2011,
            endYear: 2013,
        });
        expect(person.allImages.map((image) => image.url)).toEqual(["https://example.com/p.jpg"]);
    });

    it("does not reuse an earlier identity or photos after a failed refresh", async () => {
        const html = pages(
            nextData({
                mainColumnData: {
                    images: { edges: [{ node: { url: "https://example.com/first.jpg" } }] },
                },
            })
        );
        const api = spyOn(client, "graphqlRequest").mockResolvedValue({ name: { id, nameText } });
        const resolver = new IMDBPersonDetailsResolver(url);
        expect((await resolver.getDetails())?.allImages).toHaveLength(1);
        html.mockRejectedValue(new Error("Page failed"));
        api.mockResolvedValue({ name: { id, nameText: { text: "New Name" } } });
        expect(await resolver.getDetails()).toMatchObject({ name: "New Name", allImages: [] });
        api.mockResolvedValue({ name: null });
        expect(await resolver.getDetails()).toBeUndefined();
        api.mockRejectedValue(new Error("Service unavailable"));
        await expect(resolver.getDetails()).rejects.toThrow("Service unavailable");
    });

    it("ignores malformed optional data and reports malformed identities separately", async () => {
        pages(
            nextData({ mainColumnData: { knownFor: { edges: {} }, images: { edges: {} } } }),
            nextData({ contentData: { data: { name: { all_images: { edges: {} } } } } })
        );
        const api = spyOn(client, "graphqlRequest").mockResolvedValue({
            name: { id, nameText, nickNames: {}, credits: { edges: {} } },
        });
        const person = await getPersonDetailsByUrl(url);
        expect(person.knownFor).toEqual([]);
        expect(person.allImages).toEqual([]);
        expect(person.filmography).toEqual([]);
        expect(person.personalDetails).toEqual([]);
        api.mockResolvedValue({ name: { id, nameText: { text: 123 } } });
        await expect(new IMDBPersonDetailsResolver(url).getDetails()).rejects.toMatchObject({
            code: "INVALID_RESPONSE",
        });
    });

    it("rejects a missing person instead of returning a blank object", async () => {
        pages();
        spyOn(client, "graphqlRequest").mockResolvedValue({ name: null });
        await expect(getPersonDetailsByIMDBId(id)).rejects.toThrow();
    });

    it("forwards options to every source and never turns cancellation into a partial success", async () => {
        const controller = new AbortController();
        const options = { signal: controller.signal, timeoutMs: 1000 };
        const html = pages();
        const api = spyOn(client, "graphqlRequest").mockResolvedValue({ name: { id, nameText } });
        const resolver = new IMDBPersonDetailsResolver(`${url}bio?ref_=test`);
        const pending = resolver.getDetails(options);
        controller.abort(new Error("Stopped"));
        await expect(pending).rejects.toThrow("Stopped");
        expect(html).toHaveBeenCalledWith(url, undefined, options);
        expect(html).toHaveBeenCalledWith(`${url}mediaindex`, undefined, options);
        expect(api).toHaveBeenCalledWith(expect.any(String), { id }, options);
        await expect(resolver.getDetails(options)).rejects.toThrow("Stopped");
        expect(api).toHaveBeenCalledTimes(1);
    });
});
