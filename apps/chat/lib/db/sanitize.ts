// Postgres text and jsonb columns reject U+0000, so strip it from anything persisted.
const NUL_PATTERN = /\u0000/g;

export function stripNulChars<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(NUL_PATTERN, "") as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => stripNulChars(item)) as T;
  }

  if (value !== null && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [stripNulChars(key), stripNulChars(item)]),
    ) as T;
  }

  return value;
}
