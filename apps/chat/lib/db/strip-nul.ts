// Postgres rejects U+0000 in `text` columns and in `jsonb` strings
// ("unsupported Unicode escape sequence"), so strip it before writing.
const NUL_PATTERN = /\u0000/g;

export function stripNulFromText(value: string): string {
  return value.replace(NUL_PATTERN, "");
}

export function stripNulFromJson<T>(value: T): T {
  if (typeof value === "string") {
    return stripNulFromText(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => stripNulFromJson(item)) as T;
  }

  if (value !== null && typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype && prototype !== null) {
      return value;
    }

    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [stripNulFromText(key), stripNulFromJson(item)]),
    ) as T;
  }

  return value;
}
