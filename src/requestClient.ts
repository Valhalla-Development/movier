import type { AxiosRequestConfig } from "axios";
import axios from "axios";
import { IMDB_API_BASE_URL, IMDB_BASE_URL, TMDB_API_BASE_URL } from "./constants";
import type { IRequestOptions } from "./interfaces";
import { MovierError } from "./MovierError";
import { tmdbCredential } from "./utils/tmdbAuth";

type Params = Record<string, boolean | number | string | undefined>;

const imdbHeaders = {
    "Accept-Language": "en-US,en",
    Origin: IMDB_BASE_URL,
    Referer: `${IMDB_BASE_URL}/`,
    "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

async function request<T>(
    service: "IMDb" | "TMDB",
    config: AxiosRequestConfig,
    { signal, timeoutMs = 15_000 }: IRequestOptions = {}
) {
    signal?.throwIfAborted();
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
        throw new RangeError("timeoutMs must be a positive integer no greater than 2147483647");
    }
    const deadline = AbortSignal.timeout(timeoutMs);
    try {
        const { data, status } = await axios.request<T>({
            maxContentLength: 16 * 1024 * 1024,
            maxRedirects: 0,
            ...config,
            signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        });
        return { data, status };
    } catch (error) {
        signal?.throwIfAborted();
        throw requestError(service, error, deadline.aborted, timeoutMs);
    }
}

function retrySeconds(raw: unknown) {
    if (typeof raw !== "string") {
        return;
    }
    const seconds = /^\d+$/u.test(raw)
        ? Number(raw)
        : Math.ceil((Date.parse(raw) - Date.now()) / 1000);
    return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined;
}

function requestError(service: string, error: unknown, timedOut: boolean, timeoutMs: number) {
    if (timedOut) {
        return new MovierError("TIMEOUT", `${service} request timed out after ${timeoutMs}ms`);
    }
    // Axios errors carry headers, proxy credentials and response bodies, even in their cause.
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status) {
        const retry = axios.isAxiosError(error)
            ? error.response?.headers?.["retry-after"]
            : undefined;
        return new MovierError(
            "HTTP_ERROR",
            `${service} request failed (HTTP ${status})`,
            status,
            retrySeconds(retry)
        );
    }
    return new MovierError("NETWORK_ERROR", `Could not complete the ${service} request`);
}

export function getRequest(url: string, params?: Params, options?: IRequestOptions) {
    const page = URL.parse(url);
    if (page?.origin !== IMDB_BASE_URL || page.username || page.password) {
        throw new TypeError("Expected an HTTPS page on www.imdb.com");
    }
    return request<string>(
        "IMDb",
        {
            url: page.href,
            headers: imdbHeaders,
            params,
            responseType: "text",
            maxRedirects: 3,
            beforeRedirect(target) {
                if (
                    target.protocol !== "https:" ||
                    target.hostname !== "www.imdb.com" ||
                    (target.port && Number(target.port) !== 443) ||
                    target.auth
                ) {
                    throw new TypeError("Invalid IMDb redirect");
                }
            },
        },
        options
    );
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function tmdbGetRequest<T = unknown>(
    path: string,
    readAccessToken: string | { tmdbApiKey: string },
    params: Params = {},
    options?: IRequestOptions
): Promise<T> {
    const credential = tmdbCredential(
        typeof readAccessToken === "string"
            ? { tmdbReadAccessToken: readAccessToken }
            : readAccessToken
    );
    const token = typeof credential === "string" ? credential : credential.tmdbApiKey;
    if (!token || /[\r\n]/u.test(token)) {
        throw new TypeError("Invalid TMDB Read Access Token");
    }
    if (!/^\/[a-zA-Z0-9_/]+$/u.test(path)) {
        throw new TypeError("Invalid TMDB endpoint");
    }
    const { data } = await request<unknown>(
        "TMDB",
        {
            url: `${TMDB_API_BASE_URL}${path}`,
            headers: {
                Accept: "application/json",
                ...(typeof credential === "string" && { Authorization: `Bearer ${token}` }),
            },
            params: {
                language: "en-US",
                include_adult: false,
                ...params,
                ...(typeof credential !== "string" && { api_key: token }),
            },
        },
        options
    );
    if (!isRecord(data) || data.success === false) {
        throw new MovierError("INVALID_RESPONSE", "TMDB returned an invalid response");
    }
    return data as T;
}

export async function graphqlRequest<T>(
    query: string,
    variables: Record<string, unknown>,
    options?: IRequestOptions
): Promise<T> {
    const { data } = await request<unknown>(
        "IMDb",
        {
            url: IMDB_API_BASE_URL,
            method: "POST",
            headers: { ...imdbHeaders, "x-imdb-client-name": "imdb-web-next" },
            data: { query, variables },
        },
        options
    );

    // A nested field can fail independently of the title or person record.
    if (
        !(isRecord(data) && isRecord(data.data)) ||
        (Array.isArray(data.errors) &&
            data.errors.length &&
            !Object.values(data.data).some(isRecord))
    ) {
        throw new MovierError("INVALID_RESPONSE", "IMDb returned an invalid GraphQL response");
    }
    return data.data as T;
}
