export function searchText(value: unknown) {
    return typeof value === "string" ? value.trim().replace(/\s+/gu, " ") : "";
}

export function parseTitleQuery(query: string, year?: number | null) {
    if (year !== undefined) {
        if (year !== null && !(Number.isInteger(year) && year >= 1000 && year <= 9999)) {
            throw new RangeError("year must be a four-digit integer or null.");
        }
        return { nameWithoutYear: query, requestedYear: year };
    }
    const match = /^(?<name>.+) (?:\((?<wrapped>\d{4})\)|(?<plain>\d{4}))$/u.exec(query)?.groups;
    return match
        ? { nameWithoutYear: match.name, requestedYear: Number(match.wrapped ?? match.plain) }
        : { nameWithoutYear: query, requestedYear: null };
}
