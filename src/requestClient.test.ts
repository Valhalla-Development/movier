import { afterEach, expect, test } from "bun:test";
import { inspect } from "node:util";
import type { InternalAxiosRequestConfig } from "axios";
import axios, { AxiosError } from "axios";
import { parse } from "graphql";
import { IMDB_API_BASE_URL, IMDB_BASE_URL, TMDB_API_BASE_URL } from "./constants";
import { personDetailsQuery } from "./gql/personDetailsQuery";
import { titleDetailsQuery } from "./gql/titleDetailsQuery";
import { MovierError } from "./MovierError";
import { getRequest, graphqlRequest, tmdbGetRequest } from "./requestClient";

const originalAdapter = axios.defaults.adapter;
afterEach(() => {
    axios.defaults.adapter = originalAdapter;
});

function response(config: InternalAxiosRequestConfig, data: unknown, status = 200) {
    return { config, data, headers: {}, status, statusText: "" };
}

test("sends valid GraphQL documents with variables and accepts partial results", async () => {
    for (const query of [titleDetailsQuery, personDetailsQuery]) {
        expect(parse(query).definitions.length).toBeGreaterThan(0);
    }
    let request: InternalAxiosRequestConfig | undefined;
    axios.defaults.adapter = (config) => {
        request = config;
        return Promise.resolve(
            response(config, { data: { title: { id: "tt1" } }, errors: [{ message: "no images" }] })
        );
    };
    expect(await graphqlRequest(titleDetailsQuery, { titleId: "tt1" })).toEqual({
        title: { id: "tt1" },
    });
    expect(request?.method).toBe("post");
    expect(request?.url).toBe(IMDB_API_BASE_URL);
    expect(request?.headers.get("x-imdb-client-name")).toBe("imdb-web-next");
    expect(request?.headers.has("Authorization")).toBe(false);
    expect(JSON.parse(request?.data)).toEqual({
        query: titleDetailsQuery,
        variables: { titleId: "tt1" },
    });
});

test("rejects provider errors, HTML and malformed JSON envelopes", async () => {
    const invalid = [{ errors: [{}], data: { title: null } }, "<html>wait</html>", null, []];
    await Promise.all(
        invalid.map(async (data) => {
            axios.defaults.adapter = (config) => Promise.resolve(response(config, data));
            await expect(
                graphqlRequest(titleDetailsQuery, { titleId: "tt1" })
            ).rejects.toMatchObject({
                code: "INVALID_RESPONSE",
            });
        })
    );
    axios.defaults.adapter = (config) => Promise.resolve(response(config, "<html>wait</html>"));
    await expect(tmdbGetRequest("/search/person", "dummy")).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
    });
});

test("keeps TMDB credentials within a single request even on HTTP errors", async () => {
    let request: InternalAxiosRequestConfig | undefined;
    axios.defaults.adapter = (config) => {
        request = config;
        return Promise.reject(
            new AxiosError(
                "private test marker",
                "ERR_BAD_REQUEST",
                config,
                undefined,
                response(config, {}, 401)
            )
        );
    };
    const error: unknown = await tmdbGetRequest("/search/multi", " dummy-token ", {
        query: "café",
    }).catch((cause: unknown) => cause);
    expect(request?.url).toBe(`${TMDB_API_BASE_URL}/search/multi`);
    expect(request?.headers.get("authorization")).toBe("Bearer dummy-token");
    expect(request?.maxRedirects).toBe(0);
    expect(request?.params).toEqual({ language: "en-US", include_adult: false, query: "café" });
    expect(error).toBeInstanceOf(MovierError);
    expect(error).toMatchObject({ code: "HTTP_ERROR", status: 401 });
    expect(inspect(error, { depth: null })).not.toMatch(/dummy-token|private test marker/u);
});

test("enforces the IMDb origin and restricts redirects", async () => {
    expect(() => getRequest("https://example.org")).toThrow(TypeError);
    let request: InternalAxiosRequestConfig | undefined;
    axios.defaults.adapter = (config) => {
        request = config;
        return Promise.resolve(response(config, "<html></html>"));
    };
    expect(await getRequest(`${IMDB_BASE_URL}/name/nm12/`)).toEqual({
        data: "<html></html>",
        status: 200,
    });
    expect(request?.headers.has("authorization")).toBe(false);
    expect(request?.maxContentLength).toBeGreaterThan(0);
    const redirect = request?.beforeRedirect;
    expect(() =>
        redirect?.(
            { protocol: "https:", hostname: "example.org" },
            { headers: {}, statusCode: 302 },
            { headers: {}, method: "GET", url: IMDB_BASE_URL }
        )
    ).toThrow();
    expect(() =>
        redirect?.(
            { protocol: "https:", hostname: "www.imdb.com" },
            { headers: {}, statusCode: 302 },
            { headers: {}, method: "GET", url: IMDB_BASE_URL }
        )
    ).not.toThrow();
});

test("honors caller cancellation, validates timeouts and bounds a hung request", async () => {
    let calls = 0;
    axios.defaults.adapter = (config) =>
        new Promise((_, reject) => {
            calls += 1;
            config.signal?.addEventListener?.("abort", () => reject(new Error("aborted")));
        });
    const controller = new AbortController();
    const request = tmdbGetRequest("/search/multi", "dummy", {}, { signal: controller.signal });
    const cancellation = new Error("user canceled");
    controller.abort(cancellation);
    await expect(request).rejects.toBe(cancellation);
    await expect(graphqlRequest(titleDetailsQuery, {}, { signal: controller.signal })).rejects.toBe(
        cancellation
    );
    await expect(graphqlRequest(titleDetailsQuery, {}, { timeoutMs: 0 })).rejects.toThrow(
        RangeError
    );
    await expect(graphqlRequest(titleDetailsQuery, {}, { timeoutMs: 10 })).rejects.toMatchObject({
        code: "TIMEOUT",
    });
    expect(calls).toBe(2);
});
test("scopes v3 keys and normalized bearer tokens to TMDB", async () => {
    axios.defaults.adapter = (config) => {
        expect(config.maxRedirects).toBe(0);
        if (config.params.api_key) {
            expect(config.params.api_key).toBe("fixture");
            expect(config.headers.has("authorization")).toBe(false);
        } else {
            expect(config.headers.get("authorization")).toBe("Bearer fixture");
        }
        return Promise.resolve(response(config, {}));
    };
    await tmdbGetRequest("/movie/1", { tmdbApiKey: " fixture " });
    await tmdbGetRequest("/movie/1", " Bearer fixture ");
    await expect(tmdbGetRequest("/movie/1", { tmdbApiKey: "bad&input" })).rejects.toThrow(
        TypeError
    );
});
