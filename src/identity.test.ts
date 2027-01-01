import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { getPersonDetailsByIMDBId, getTitleDetailsByIMDBId } from "./index";
import { MovierError } from "./MovierError";
import * as client from "./requestClient";

afterEach(() => mock.restore());
test("rejects unrelated provider records even with valid metadata", async () => {
    spyOn(client, "graphqlRequest")
        .mockResolvedValueOnce({ title: { id: "tt9999999", titleText: { text: "Wrong" } } })
        .mockResolvedValueOnce({ name: { id: "nm9999999", nameText: { text: "Wrong" } } });
    spyOn(client, "getRequest").mockResolvedValue({ data: "", status: 200 });
    await expect(getTitleDetailsByIMDBId("tt1234567")).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
    });
    await expect(getPersonDetailsByIMDBId("nm1234567")).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
    });
});

test("only transient optional trailer failures degrade to an empty list", async () => {
    spyOn(client, "graphqlRequest").mockResolvedValue({
        title: { id: "tt1234567", titleText: { text: "Movie" } },
    });
    const failure = new MovierError("HTTP_ERROR", "Busy", 503);
    const tmdb = spyOn(client, "tmdbGetRequest").mockRejectedValue(failure);
    const onTrailerError = mock(() => undefined);
    const opts = { tmdbReadAccessToken: "fixture", onTrailerError };
    const lookup = () => getTitleDetailsByIMDBId("tt1234567", opts);
    expect(await lookup()).toMatchObject({ name: "Movie", trailers: [] });
    expect(onTrailerError).toHaveBeenCalledWith(failure);
    await expect(
        getTitleDetailsByIMDBId("tt1234567", { ...opts, select: { trailers: true } })
    ).rejects.toBe(failure);
    tmdb.mockRejectedValue(new MovierError("HTTP_ERROR", "Unauthorized", 401));
    await expect(lookup()).rejects.toMatchObject({ status: 401 });
    const signal = AbortSignal.abort(new Error("cancelled"));
    await expect(getTitleDetailsByIMDBId("tt1234567", { ...opts, signal })).rejects.toThrow(
        "cancelled"
    );
});

test("rejects an unverified GraphQL profile and a conflicting HTML fallback", async () => {
    spyOn(client, "graphqlRequest")
        .mockResolvedValueOnce({ name: { nameText: { text: "Unknown" } } })
        .mockRejectedValueOnce(new Error("IMDb offline"));
    const pageProps = { aboveTheFold: { id: "nm9999999", nameText: { text: "Other" } } };
    spyOn(client, "getRequest").mockResolvedValue({
        status: 200,
        data: `<script id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps } })}</script>`,
    });
    const lookup = () => getPersonDetailsByIMDBId("nm1234567", { select: { name: true } });
    await expect(lookup()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    await expect(lookup()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

test("a second-stage trailer timeout is observable and preserves the title", async () => {
    spyOn(client, "graphqlRequest").mockResolvedValue({ title: { id: "tt1234567" } });
    const busy = new MovierError("TIMEOUT", "Timed out");
    const tmdb = spyOn(client, "tmdbGetRequest")
        .mockResolvedValueOnce({ movie_results: [{ id: 42 }] })
        .mockRejectedValueOnce(busy);
    const onTrailerError = mock(() => undefined);
    const opts = {
        tmdbApiKey: "fixture",
        onTrailerError,
        select: { name: true, trailers: true },
    } as const;
    expect((await getTitleDetailsByIMDBId("tt1234567", opts)).trailers).toEqual([]);
    expect(onTrailerError).toHaveBeenCalledWith(busy);
    tmdb.mockResolvedValueOnce({});
    await expect(getTitleDetailsByIMDBId("tt1234567", opts)).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
    });
});
