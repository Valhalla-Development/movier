<div align="center">
  <img id="top" src="https://raw.githubusercontent.com/Zoha/files/master/movier/images/movier%20image%20v1.jpg" width="100%" alt="movier package image">

# 🎥 Movier · IMDb details and TMDB search for Node.js and Bun 🚀

  <p>
    <a href="https://discord.gg/Q3ZhdRJ"><img src="https://img.shields.io/discord/495602800802398212.svg?colorB=5865F2&logo=discord&logoColor=white&style=for-the-badge" alt="Discord"></a>
    <a href="https://github.com/Valhalla-Development/movier/stargazers"><img src="https://img.shields.io/github/stars/Valhalla-Development/movier.svg?style=for-the-badge&color=yellow" alt="Stars"></a>
    <a href="https://github.com/Valhalla-Development/movier/network/members"><img src="https://img.shields.io/github/forks/Valhalla-Development/movier.svg?style=for-the-badge&color=orange" alt="Forks"></a>
    <a href="https://github.com/Valhalla-Development/movier/issues"><img src="https://img.shields.io/github/issues/Valhalla-Development/movier.svg?style=for-the-badge&color=red" alt="Issues"></a>
    <a href="https://github.com/Valhalla-Development/movier/blob/main/LICENSE"><img src="https://img.shields.io/github/license/Valhalla-Development/movier.svg?style=for-the-badge&color=blue" alt="License"></a>
    <br>
    <a href="https://app.codacy.com/gh/Valhalla-Development/movier/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_grade"><img src="https://img.shields.io/codacy/grade/27577e1b6cdd4706b3135a2574859d3d?style=for-the-badge&color=brightgreen" alt="Codacy"></a>
    <a href="https://www.imdb.com/"><img src="https://img.shields.io/badge/Data%20from-IMDb-F5C518?style=for-the-badge&logoColor=000000" alt="Data from IMDb"></a>
    <a href="#"><img src="https://img.shields.io/badge/Made%20with-TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="Made with TypeScript"></a>
  </p>
</div>

---

## 🌟 Get started

Movier looks up movies, series, episodes and people. **Already have an IMDb ID or URL?** You can fetch details without a token. Searches by name use TMDB and accept a TMDB v3 API key or a [TMDB Read Access Token](https://www.themoviedb.org/settings/api) on each call.

## 🛠️ Installation

Use Node.js **22.13.0 or newer** or Bun. Install with your preferred package manager.

```bash
bun add @valhalladev/movier
# or
npm install @valhalladev/movier
# or
yarn add @valhalladev/movier
```

## 🚀 Usage

### Look up a title or person by ID

```typescript
import { getPersonDetailsByIMDBId, getTitleDetailsByIMDBId } from "@valhalladev/movier";

const movie = await getTitleDetailsByIMDBId("tt0816692", {
    select: { name: true, titleYear: true, mainRate: true },
});
console.log(movie.name, movie.titleYear, movie.mainRate.rate);

const person = await getPersonDetailsByIMDBId("nm2225369", {
    select: { name: true, birthDate: true },
});
console.log(person.name, person.birthDate?.getFullYear());
```

Omit `select` for a full result. With `select`, only fields set to `true` are returned. TypeScript infers those keys. Small selections skip unrelated GraphQL fields and page requests. With an ID or URL, `select: {}` returns `{}` without a network request. Selecting only local metadata such as `mainSource` also skips the provider and does not check that the record exists.

**Compatibility note.** Earlier GraphQL versions ignored `select`. Remove it if your code relies on getting the full object.

### Look up an IMDb link

```typescript
import { getPersonDetailsByUrl, getTitleDetailsByUrl } from "@valhalladev/movier";

const episode = await getTitleDetailsByUrl("https://www.imdb.com/title/tt1480055/", {
    select: { name: true, episode: true },
});
console.log(episode.episode?.seriesName, episode.episode?.seasonNumber);

const profile = await getPersonDetailsByUrl("https://www.imdb.com/name/nm2225369/");
console.log(profile.knownFor);
```

Use `tt` IDs for titles and `nm` IDs for people. Movier accepts links on `imdb.com`, `www.imdb.com` and `m.imdb.com`, including locale prefixes and shared links with tracking parameters. It rebuilds the canonical HTTPS URL before fetching a page.

### Fetch localized media metadata

Use `getMediaMetadata` for JSON responses with localized names, artwork and provider ratings. An IMDb movie rating needs only a title ID.

```typescript
import { getMediaMetadata } from "@valhalladev/movier";

const movie = await getMediaMetadata(
    { type: "movie", imdbId: "tt0816692" },
    { select: { rating: true } }
);
console.log(movie.rating?.source, movie.rating?.value, movie.rating?.votes);

const options = {
    tmdbReadAccessToken: process.env.TMDB_READ_ACCESS_TOKEN,
    language: "de-DE",
    timeoutMs: 5000,
    signal: AbortSignal.timeout(6000),
};
const series = await getMediaMetadata({ type: "series", imdbId: "tt0944947" }, options);
const special = await getMediaMetadata(
    { type: "episode", tmdbId: 1399, season: 0, episode: 1 },
    { ...options, select: { title: true, episodeTitle: true, poster: true, still: true } }
);
console.log(series.tmdbId, special.episodeTitle, special.issues);
```

- Pass a positive TMDB ID or an IMDb title ID with 7 to 12 digits. For episodes, use the **parent series ID**. Season zero covers specials. Episode numbers start at one. A lookup that needs both IDs checks the exact mapping and rejects ambiguous matches.
- `title` and `year` refer to the film or series. Episodes also have `episodeTitle` and `still`. The season poster takes precedence over the series poster. Image fields are absolute HTTPS URLs. Missing values are omitted.
- Movie ratings include `value` on a ten-point scale, `votes` and `source`. Movier prefers IMDb and falls back to a TMDB score with a positive vote count. Selecting just `rating` with an IMDb ID skips TMDB when IMDb succeeds.
- Supply either `tmdbApiKey` (v3) or `tmdbReadAccessToken` (v4, optional Bearer prefix) in server-side options. Search and trailers accept either credential. Send credentials only from the server. Keep them out of HTTP input, logs and cache keys.
- The default language is `en-US`. Select only the needed fields to avoid extra requests. The default 15-second deadline covers the entire metadata operation. Caller cancellation rejects with the signal reason. Expiry rejects with `MovierError` code `TIMEOUT`. Invalid arguments reject before requests.

**HTTP integration.** Return the metadata object as JSON. Its `status` is `ok`, `partial`, `missing` or `unavailable`. Read `issues` for the provider, affected resource, reason, HTTP status and retryability. Preserve usable fields on partial responses. Optional data such as artwork can be absent even after a successful lookup. Use `retryAfterSeconds` for transient failures, honoring the longest provider delay with a 60-second minimum. Handle `unauthorized` by checking the server credential.

The future API handler can pass its request signal to Movier and cache by media type, IDs, language, season, episode and selected fields. A playback client can map `episodeTitle` to `episode_title`, use `rating.source` for attribution, and retain the player title when localized text is missing. The handler, cache and desktop HTTP adapter belong in the consuming applications.

### Search by name

Movier checks literal titles such as `Blade Runner 2049` first. If a bare four-digit suffix has no exact title match, the fallback requires a matching release year. Use `Blade Runner (1982)` for a ranking hint, `year: 1982` for a strict filter on `Blade Runner`, or `year: null` for a literal search.

Keep your token on the server. Movier reads it from the options you pass in the call. This example reads the value from your application's environment.

```typescript
import {
    getPersonDetailsByName,
    getTitleDetailsByName,
    searchPersonByName,
    searchTitleByName,
    TitleMainType,
} from "@valhalladev/movier";

const tmdbReadAccessToken = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
if (!tmdbReadAccessToken) {
    throw new Error("Set TMDB_READ_ACCESS_TOKEN to search by name.");
}

const auth = { tmdbReadAccessToken };
const movies = await searchTitleByName("Interstellar", {
    ...auth,
    specificType: TitleMainType.Movie,
    year: 2014,
    limit: 5,
});
const people = await searchPersonByName("Jennifer Lawrence", {
    ...auth,
    exactMatch: true,
});

// Resolve the first usable match. Title details options are the third argument.
const film = await getTitleDetailsByName("Interstellar (2014)", auth, {
    select: { name: true, plot: true, trailers: true },
});
const actor = await getPersonDetailsByName("Jennifer Lawrence", {
    ...auth,
    select: { name: true, filmography: true },
});
```

| Search option  | Behavior                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------ |
| `page`         | TMDB page from 1 to 500. Defaults to 1.                                                                            |
| `limit`        | Up to 25 unique IMDb matches from this page. Use 1 for the top match.                                              |
| `exactMatch`   | Ignores case and repeated whitespace. Titles can also match their original name.                                   |
| `specificType` | Restricts title searches to `TitleMainType.Movie` or `TitleMainType.Series`, the two types exposed by TMDB search. |
| `year`         | Filters titles by release year. Use `year: null` to keep a numeric suffix such as the one in `Blade Runner 2049`.  |

Each result includes an IMDb URL, source ID, thumbnail URL and ranking score. Results without a usable IMDb ID are skipped. A failed ID lookup can leave a shorter list. Authentication, rate-limit and complete provider failures reject the search.

### Fetch a match without searching again

```typescript
import {
    getPersonDetailsByFoundedPersonDetails,
    getTitleDetailsByFoundedTitleDetails,
} from "@valhalladev/movier";

// Use the movies, people and auth values from the previous example.
if (movies[0]) {
    const title = await getTitleDetailsByFoundedTitleDetails(movies[0], auth);
    console.log(title.trailers);
}
if (people[0]) {
    const person = await getPersonDetailsByFoundedPersonDetails(people[0]);
    console.log(person.miniBio);
}
```

The default export calls `getTitleDetailsByName`. CommonJS callers can use `const movier = require("@valhalladev/movier")` and access named functions or `movier.default`.

### Read the results

- **IMDb identity** checks reject conflicting IDs with `INVALID_RESPONSE`. An unverified redirect or alias requires a lookup with the canonical ID.
- **Optional trailer failures** return `trailers: []` with the successful IMDb data on timeouts, network failures, HTTP 429 or 5xx responses. Pass `onTrailerError` to observe the sanitized error. Trailer-only requests, cancellation, authentication errors and malformed responses still reject.
- **Trailers** come from TMDB. Supply `tmdbReadAccessToken` or `tmdbApiKey` for a direct title lookup. By-name lookups reuse the search token. Without a credential, `trailers` is empty. Omit it from a selection to skip the video requests.
- **Episode details** include the parent series name, source link and available season and episode numbers. Movies have no `episode` value.
- **Box office** amounts keep the reported units. Check `budgetCurrency`, `worldwideCurrency`, `opening.currency` and `mainCountries.currency` before comparing them.
- **Dates** use local calendar time. A partial release date uses the first day of the known month or year. Missing required release and opening dates are invalid `Date` objects and serialize to `null`. Optional birth and death dates are omitted unless complete.
- **Profiles** can be partial if IMDb serves only its page or its API. A missing gallery, biography or filmography can mean that data was unavailable.

See the [TypeScript interfaces](src/interfaces.ts) for current fields. The [example responses](examples/results) are historical snapshots. Provider data and field values can change.

### Cancel a lookup or handle errors

```typescript
import { getTitleDetailsByIMDBId, MovierError } from "@valhalladev/movier";

try {
    const result = await getTitleDetailsByIMDBId("tt0816692", {
        signal: AbortSignal.timeout(10_000),
        timeoutMs: 5_000,
        select: { name: true, mainRate: true },
    });
    console.log(result.name);
} catch (error) {
    if (error instanceof MovierError) {
        console.error(error.code, error.status);
    } else {
        throw error;
    }
}
```

All lookups accept `signal` and `timeoutMs`. The timeout applies to each request and defaults to 15 seconds. Pass a signal to cancel the entire lookup. Cancellation preserves the signal's reason.

An empty search returns `[]`. A missing detail record or unmatched by-name lookup throws `MovierError` with `NOT_FOUND`. Other provider codes are `HTTP_ERROR`, `NETWORK_ERROR`, `TIMEOUT` and `INVALID_RESPONSE`. The HTTP status is available when applicable. Input validation errors are separate.

## 🧪 Development

Use Bun 1.5.0 or newer for the development commands.

```bash
bun install --frozen-lockfile
bun run lint
bun run type-check
bun run test
bun run build
bun run test:package
```

The default suite runs offline. The package check exercises CommonJS and ESM after building. Run `bun run test:live` for public IMDb checks that depend on network access and current provider data.

To refresh the four example files, set `TMDB_READ_ACCESS_TOKEN` and run `bun scripts/generateExampleResults.ts`. The script also accepts the older `TMDB_ACCESS_TOKEN` variable.

## 🤝 Contributing

We welcome contributions that help movier stay useful and reliable. Before you start work, please review our [CONTRIBUTING guide](https://github.com/Valhalla-Development/movier/blob/main/CONTRIBUTING.md) so you understand the workflow, Code of Conduct, and release expectations. Follow the listed steps (fork, branch, commit, push, open a PR) and keep your PR description detailed so reviewers can follow the changes you made.

## 📜 License

This project is licensed under the [MIT License](https://github.com/Valhalla-Development/movier/blob/main/LICENSE) – feel free to fork, adapt, and redistribute with attribution.

## 🙏 Acknowledgements

- [IMDb](https://www.imdb.com/) for the data that powers movier’s lookups
- [Zoha](https://github.com/Zoha) for the original movier project and parser work
- Everyone who tests, files issues, or contributes to movier’s continued usefulness

## 📬 Support & Community

Got questions or need help? Join our [Discord server](https://discord.gg/Q3ZhdRJ) for support and to connect with other bot developers!

---

<div align="center">

💻 Crafted with ❤️ by [Valhalla-Development](https://github.com/Valhalla-Development) & [Zoha](https://github.com/Zoha/movier)

[🐛 Spotted an issue?](https://github.com/Valhalla-Development/movier/issues/new?assignees=&labels=bug&projects=&template=bug_report.yml&title=%5BBUG%5D+Short+Description) | [💡 Got an idea?](https://github.com/Valhalla-Development/movier/issues/new?assignees=&labels=enhancement&projects=&template=feature_request.yml&title=%5BFeature%5D+Short+Description) | [🤔 Need help?](https://discord.gg/Q3ZhdRJ)

<a href="#top">🔝 Back to Top</a>
</div>

## Migrating to v5.0.0

Remove `select` for complete records. Pass the canonical IMDb ID when an alias returns a conflicting record. Use parentheses for a release hint, as in `Dune (2021)`. Observe optional trailer outages with `onTrailerError`.

Use only provider data and endpoints you are authorized to access. Keep TMDB credentials server-side. Movier grants no provider permissions. Review provider terms, attribution and caching requirements before serving results.
