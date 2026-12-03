import http from "node:http";
import https from "node:https";
import axios from "axios";
import { GraphQLClient } from "graphql-request";
import { IMDB_API_BASE_URL, TMDB_API_BASE_URL } from "./constants";

interface getRequestResponse {
    data: string;
    status: number;
}

const httpAgent = new http.Agent({ keepAlive: false });
const httpsAgent = new https.Agent({ keepAlive: false });

export function getRequest(
    url: string,
    params?: { [key: string]: number | boolean | string }
): Promise<getRequestResponse> {
    return axios.get(url, {
        headers: {
            "Accept-language": "en-US,en",
            Origin: "https://www.imdb.com",
            Referer: "https://www.imdb.com/",
            "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        },
        params,
        httpAgent,
        httpsAgent,
    });
}

export async function tmdbGetRequest<T = unknown>(
    path: string,
    readAccessToken: string,
    params: { [key: string]: number | boolean | string | undefined } = {}
): Promise<T> {
    const result = await axios.get(`${TMDB_API_BASE_URL}${path}`, {
        headers: {
            Accept: "application/json",
            Authorization: `Bearer ${readAccessToken}`,
        },
        params: {
            language: "en-US",
            include_adult: false,
            ...params,
        },
        httpAgent,
        httpsAgent,
    });
    return result.data as T;
}

const gqlClient = new GraphQLClient(IMDB_API_BASE_URL, {
    headers: {
        "Accept-language": "en-US,en",
        Origin: "https://www.imdb.com",
        Referer: "https://www.imdb.com/",
        "x-imdb-client-name": "imdb-web-next",
        "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    },
});

export async function graphqlRequest(query: string, variables: Record<string, unknown>) {
    const result = await gqlClient.request(query, variables);
    return result;
}
