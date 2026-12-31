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

Movier looks up movies, series, episodes and people. **Already have an IMDb ID or URL?** You can fetch details without a token. Searches by name use TMDB and require a [TMDB Read Access Token](https://www.themoviedb.org/settings/api) on each call.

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

### Search by name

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

Without an explicit `year`, a trailing year like `2014` or `(2014)` boosts matches from that year. Each result includes an IMDb URL, source ID, thumbnail URL and ranking score. Results without a usable IMDb ID are skipped. A failed ID lookup can leave a shorter list. Authentication, rate-limit and complete provider failures reject the search.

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

- **Trailers** come from TMDB. Supply `tmdbReadAccessToken` for a direct title lookup. By-name lookups reuse the search token. Without a token, `trailers` is empty. Omit it from a selection to skip the video requests.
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
