// Iterate the resolver's keys, never arbitrary property names supplied by callers.
export function selectedKeys<K extends string>(
    keys: K[],
    select?: Partial<Record<K, boolean>>
): K[] {
    if (select === undefined) {
        return keys;
    }
    if (!select || typeof select !== "object" || Array.isArray(select)) {
        throw new TypeError("select must be an object of fields");
    }
    return keys.filter((key) => Object.hasOwn(select, key) && select[key] === true);
}

export function pickFields<T extends object>(source: T, keys: (keyof T)[]): Partial<T> {
    const result: Partial<T> = {};
    for (const key of keys) {
        result[key] = source[key];
    }
    return result;
}
