// React's server-action reply decoder reads typed-array references (`$A1`, `$o1`, ...) with
// `formData.get(id).arrayBuffer()` and never checks the entry exists, so a crafted multipart body
// that points at a missing (or string) field crashes with an unhandled TypeError. Multipart bodies
// are decoded while streaming, so a Blob sent after the part that references it is missing too.
// `$B` blob references are checked, but still surface as a 500. Next 16.5.2 / React 19.3.1 have
// the same code. React's encoder always appends a Blob before the part that references it.
const BACKING_BLOB_REFERENCE = /^\$[AOoUSsLlGgMmVB]([0-9a-f]+)$/;

/** Returns the first `$<tag><id>` reference not backed by a Blob sent earlier in the body, if any. */
export function findMissingBlobReference(formData: FormData): string | undefined {
  const blobKeys = new Set<string>();
  let missing: string | undefined;
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string") {
      blobKeys.add(key);
      continue;
    }
    try {
      JSON.parse(value, (_key, item: unknown) => {
        if (missing === undefined && typeof item === "string") {
          const match = BACKING_BLOB_REFERENCE.exec(item);
          if (match && !blobKeys.has(String(parseInt(match[1], 16)))) missing = item;
        }
        return item;
      });
    } catch {
      // Not a JSON model part; React rejects it on its own.
    }
    if (missing !== undefined) return missing;
  }
  return undefined;
}
