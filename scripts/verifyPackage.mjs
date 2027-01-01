import assert from "node:assert/strict";
import { createRequire } from "node:module";
import movier, * as esm from "@valhalladev/movier";

const require = createRequire(import.meta.url);
const cjs = require("@valhalladev/movier");
assert.equal(typeof movier, "function");
assert.equal(typeof cjs.default, "function");
assert.equal(cjs.default, cjs.getTitleDetailsByName);
for (const key of Object.keys(cjs)) {
    if (key !== "default") {
        assert.equal(esm[key], cjs[key], key);
        assert.equal(movier[key], cjs[key], key);
    }
}

// Keep the compiled resolvers, HTTP configuration and JSON parsing in the test path.
// Only replace the network adapter, so this check works without provider credentials.
const axios = require("axios");
const { adapter } = axios.defaults;
const requests = [];
axios.defaults.adapter = (config) => {
    const { hostname, pathname } = new URL(config.url);
    requests.push(pathname);
    let data;
    if (hostname === "api.graphql.imdb.com") {
        const { variables } = JSON.parse(config.data);
        data = variables.titleId
            ? { data: { title: { id: variables.titleId, titleText: { text: "Example" } } } }
            : { data: { name: { id: "nm0001", nameText: { text: "Person" } } } };
    } else if (hostname === "www.imdb.com") {
        data = "<html></html>";
    } else if (hostname === "api.themoviedb.org") {
        if (pathname === "/3/search/multi") {
            data = { results: [{ id: 42, title: "Example", media_type: "movie" }] };
        } else if (pathname === "/3/movie/42/external_ids") {
            data = { imdb_id: "tt0042" };
        }
    }
    assert.ok(data, `Unexpected request to ${hostname}${pathname}`);
    return Promise.resolve({
        config,
        data: typeof data === "string" ? data : JSON.stringify(data),
        headers: {},
        status: 200,
        statusText: "OK",
    });
};

try {
    const title = await movier(
        "Example",
        { tmdbReadAccessToken: "fixture" },
        { select: { name: true, mainSource: true } }
    );
    assert.deepEqual(Object.keys(title).sort(), ["mainSource", "name"]);
    assert.equal(title.name, "Example");
    assert.equal(title.mainSource.sourceId, "tt0042");
    assert.deepEqual(requests, ["/3/search/multi", "/3/movie/42/external_ids", "/"]);
    const person = await cjs.getPersonDetailsByIMDBId("nm0001");
    assert.equal(person.name, "Person");
    assert.equal(person.mainSource.sourceId, "nm0001");
    assert.equal(requests.length, 6);
    await assert.rejects(esm.getTitleDetailsByIMDBId("nm0001"), TypeError);
} finally {
    axios.defaults.adapter = adapter;
}

console.log("Verified CommonJS and ESM entry points.");
