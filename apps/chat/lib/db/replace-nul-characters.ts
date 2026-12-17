// Postgres text and jsonb columns reject U+0000. Replace it with U+FFFD rather than stripping it so
// payloads like "jav\u0000ascript:" can't collapse into a working "javascript:" URL.
export function replaceNulCharacters<T>(value: T): T {
  if (typeof value === "string") {
    return value.replaceAll("\u0000", "\uFFFD") as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => replaceNulCharacters(item)) as T;
  }

  if (value !== null && typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (prototype === Object.prototype || prototype === null) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          replaceNulCharacters(key),
          replaceNulCharacters(item),
        ]),
      ) as T;
    }
  }

  return value;
}
