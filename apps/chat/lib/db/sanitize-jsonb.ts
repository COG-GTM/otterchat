// Postgres jsonb rejects U+0000 ("unsupported Unicode escape sequence").
// Recursively strip NUL characters from all string values and object keys
// before persisting client-supplied state into jsonb columns.
export function stripNulFromJsonb<T>(value: T): T {
  if (typeof value === "string") {
    return (value.includes("\u0000") ? value.replaceAll("\u0000", "") : value) as T;
  }

  if (value === null || typeof value !== "object" || value instanceof Date) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => stripNulFromJsonb(item)) as T;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    const cleanKey = key.includes("\u0000") ? key.replaceAll("\u0000", "") : key;
    const cleanValue = stripNulFromJsonb(entry);
    if (cleanKey === "__proto__") {
      Object.defineProperty(sanitized, cleanKey, {
        configurable: true,
        enumerable: true,
        value: cleanValue,
        writable: true,
      });
    } else {
      sanitized[cleanKey] = cleanValue;
    }
  }

  return sanitized as T;
}
