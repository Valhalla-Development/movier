import { expect, test } from "bun:test";
import { TitleMainType } from "../literals";
import { convertIMDBPathToIMDBUrl } from "./convertIMDBPathToIMDBUrl";
import { extractIMDBIdFromUrl } from "./extractIMDBIdFromUrl";
import { extractNextDataFromHTML } from "./extractNextDataFromHTML";
import { getIMDBFullSizeImageFromThumbnailUrl } from "./getIMDBFullSizeImageFromThumbnailUrl";
import { attr, elements, parseHTML, textContent } from "./html";
import { getDate, getTitleType, normalizeIMDBUrl } from "./imdb";

test("canonicalizes IMDb links without copying search, fragment or subpage", () => {
    expect(normalizeIMDBUrl("http://m.imdb.com/de-DE/title/tt001/credits/?ref_=tt#nm1", "tt")).toBe(
        "https://www.imdb.com/title/tt001/"
    );
    expect(normalizeIMDBUrl("https://imdb.com/name/nm789#bio", "nm")).toBe(
        "https://www.imdb.com/name/nm789/"
    );
    expect(convertIMDBPathToIMDBUrl("/name/nm789/?ref=x&ref_=y&page=2")).toBe(
        "https://www.imdb.com/name/nm789/?page=2"
    );
    expect(convertIMDBPathToIMDBUrl("//example.org/title/tt123")).toBe("");
    expect(extractIMDBIdFromUrl("/title/tt12/?ref=tt345", "tt")).toBe("tt12");
    expect(extractIMDBIdFromUrl("https://imdb.com/name/tt12/", "tt")).toBe("");
});

test("rejects unrelated origins and mismatched paths", () => {
    for (const url of [
        "https://imdb.com.example.org/name/nm1",
        "https://example.org@www.imdb.com/name/nm1",
        "https://imdb.com:3000/name/nm1",
        "file:///name/nm1",
        "https://imdb.com/title/nm1",
        "https://imdb.com/name/tt1/",
        "https://imdb.com/?url=/name/nm1",
    ]) {
        expect(() => normalizeIMDBUrl(url, "nm")).toThrow(TypeError);
    }
});

test("parses local calendar dates and distinguishes TV series and episodes", () => {
    expect(getDate({ year: 2024, month: 2, day: 29 })).toEqual(new Date(2024, 1, 29));
    expect(getDate({ year: 2023, month: 2, day: 29 })).toBeUndefined();
    expect(getDate({ year: 2024, month: 12 })).toBeUndefined();
    expect(getTitleType("tvMiniSeries")).toBe(TitleMainType.Series);
    expect(getTitleType("tvEpisode")).toBe(TitleMainType.SeriesEpisode);
});

test("reads the page once for Next data and HTML fallbacks", () => {
    const html = parseHTML(`<script type='application/json' nonce="abc" id='__NEXT_DATA__'>
    {"name":"Café & friends"}</script><div class="first card"><a href="/name/nm1/">A &amp; <b>B</b></a></div>`);
    expect(extractNextDataFromHTML(html)).toEqual({ name: "Café & friends" });
    const [card] = elements(html, "div", "card");
    expect(textContent(card)).toBe("A & B");
    expect(attr(elements(card, "a")[0], "href")).toBe("/name/nm1/");
    expect(extractNextDataFromHTML('<script id="__NEXT_DATA__">{bad}</script>')).toBeUndefined();
    expect(extractNextDataFromHTML("<div>missing</div>")).toBeUndefined();
});

test("handles IMDb thumbnails without truncating full size or signed URLs", () => {
    expect(
        getIMDBFullSizeImageFromThumbnailUrl("https://images.example/a@@._V1_SX50.jpg?q=@")
    ).toBe("https://images.example/a@@.jpg?q=@");
    expect(getIMDBFullSizeImageFromThumbnailUrl("https://images.example/poster.jpg")).toBe(
        "https://images.example/poster.jpg"
    );
    expect(getIMDBFullSizeImageFromThumbnailUrl("invalid")).toBe("");
});
