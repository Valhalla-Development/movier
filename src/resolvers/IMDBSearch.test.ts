import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { TitleMainType } from "../literals";
import * as client from "../requestClient";
import { IMDBPersonSearchResolver } from "./IMDBPersonSearchResolver";
import { IMDBTitleSearchResolver } from "./IMDBTitleSearchResolver";

function page(data: string) {
    return { data, status: 200 };
}

function nextData(pageProps: object) {
    const data = JSON.stringify({ props: { pageProps } });
    return `<script type="application/json" id="__NEXT_DATA__">${data}</script>`;
}

describe("IMDb search pages", () => {
    afterEach(() => mock.restore());

    it("reads miniseries and nested release years from mixed structured data", async () => {
        const titleResults = {
            results: [
                null,
                { index: 0, listItem: { titleText: "Wrong ID" } },
                { listItem: { titleId: "tt100", titleText: "Other" } },
                {
                    index: "tt101",
                    listItem: {
                        titleText: "Story",
                        originalTitleText: "Historia",
                        titleType: { id: "tvMiniSeries" },
                        releaseYear: { year: 2020 },
                        primaryImage: { url: "photo.jpg" },
                    },
                },
            ],
        };
        const request = spyOn(client, "getRequest").mockResolvedValue(
            page(nextData({ titleResults }))
        );
        const resolver = new IMDBTitleSearchResolver("historia (2020)", {
            specificType: TitleMainType.Series,
            exactMatch: true,
        });
        expect(await resolver.getResult()).toMatchObject([
            {
                name: "Story",
                aka: "Historia",
                titleType: TitleMainType.Series,
                titleYear: 2020,
                thumbnailImageUrl: "photo.jpg",
                url: "https://www.imdb.com/title/tt101/",
            },
        ]);
        expect(request.mock.calls[0][1]).toEqual({
            exact: true,
            q: "historia",
            s: "tt",
            ref: "fn_tt_ex",
        });
        expect(resolver.originalResultList).toHaveLength(2);
    });

    it("reads the first year of a series, skips irrelevant links and avoids inventing aliases", async () => {
        spyOn(client, "getRequest").mockResolvedValue(
            page(`
            <script id="__NEXT_DATA__">invalid</script>
            <div class="find-title-result">
                <a href="/name/nm1">Actor</a>
                <a href="/title/tt1/?ref_=key" class="ipc-metadata-list-summary-item__t">You &amp; I</a>
                <div class="ipc-metadata-list-summary-item__tl">1998-2002</div>
                <div class="ipc-metadata-list-summary-item__tl">TV Series</div>
            </div>
            <div class="find-title-result"><a href="https://example.com/title/tt2">Other</a></div>
        `)
        );
        const resolver = new IMDBTitleSearchResolver("Show");
        expect(await resolver.getResult()).toMatchObject([
            {
                name: "You & I",
                titleYear: 1998,
                titleType: TitleMainType.Series,
                url: "https://www.imdb.com/title/tt1/",
                aka: "",
            },
        ]);
    });

    it("distinguishes a numeric title from release dates in legacy tables", async () => {
        spyOn(client, "getRequest").mockResolvedValue(
            page(`
            <table class="findList">
                <tr><td><img src="/poster"></td>
                    <td><a href="/title/tt1/">1917</a> (2019) aka "Original"</td>
                </tr>
                <tr><td></td><td><a href="/name/nm1/">Other</a></td></tr>
            </table>
        `)
        );
        const resolver = new IMDBTitleSearchResolver("1917");
        expect(await resolver.getResult()).toMatchObject([
            {
                name: "1917",
                titleYear: 2019,
                aka: "Original",
                thumbnailImageUrl: "/poster",
            },
        ]);
    });

    it("does not return a previous person's cached results after reloading a page", async () => {
        const profile = (nameId: string) =>
            page(
                nextData({
                    nameResults: { results: [null, { listItem: { nameText: "Jordan", nameId } }] },
                })
            );
        spyOn(client, "getRequest")
            .mockResolvedValueOnce(profile("nm1"))
            .mockResolvedValueOnce(profile("nm2"));
        const resolver = new IMDBPersonSearchResolver("Jordan");
        expect(await resolver.getResult()).toMatchObject([{ source: { sourceId: "nm1" } }]);
        expect(await resolver.getResult()).toMatchObject([{ source: { sourceId: "nm2" } }]);
    });

    it("falls back to modern and legacy person links when structured data is unusable", async () => {
        const broken = nextData({
            nameResults: { results: [{ listItem: { nameId: "tt1", nameText: "Film" } }] },
        });
        spyOn(client, "getRequest")
            .mockResolvedValueOnce(
                page(`${broken}
                <div class="find-name-result">
                    <a href="/name/nm10/"><img src="photo.jpg"></a>
                    <span class="ipc-metadata-list-summary-item__t">Jordan</span>
                </div>
            `)
            )
            .mockResolvedValueOnce(
                page(`
                <table>
                    <tr class="findResult"><td></td>
                        <td class="result_text"><a href="/name/nm11">Jordan</a></td>
                    </tr>
                </table>
            `)
            );
        const resolver = new IMDBPersonSearchResolver("jordan", { exactMatch: true });
        expect(await resolver.getResult()).toMatchObject([
            {
                name: "Jordan",
                thumbnailImageUrl: "photo.jpg",
                source: { sourceId: "nm10" },
            },
        ]);
        expect(await resolver.getResult()).toMatchObject([{ source: { sourceId: "nm11" } }]);
    });
});
