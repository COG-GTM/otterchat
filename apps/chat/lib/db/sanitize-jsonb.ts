function stripNulRecursive<T>(value: T, seen: WeakMap<object, unknown>): T {
  if (typeof value === "string") {
    return (value.includes("\u0000") ? value.replaceAll("\u0000", "") : value) as T;
  }

  if (value === null || typeof value !== "object" || value instanceof Date) {
    return value;
  }

  const cached = seen.get(value);
  if (cached !== undefined) {
    return cached as T;
  }

  if (Array.isArray(value)) {
    const sanitized: unknown[] = [];
    seen.set(value, sanitized);
    for (const item of value) {
      sanitized.push(stripNulRecursive(item, seen));
    }
    return sanitized as T;
  }

  const sanitized: Record<string, unknown> = {};
  seen.set(value, sanitized);
  for (const [key, entry] of Object.entries(value)) {
    const cleanKey = key.includes("\u0000") ? key.replaceAll("\u0000", "") : key;
    const cleanValue = stripNulRecursive(entry, seen);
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

// Postgres jsonb rejects U+0000 ("unsupported Unicode escape sequence").
// Recursively strip NUL characters from all string values and object keys
// before persisting client-supplied state into jsonb columns.
export function stripNulFromJsonb<T>(value: T): T {
  return stripNulRecursive(value, new WeakMap());
}
