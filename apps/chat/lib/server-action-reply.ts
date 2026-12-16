// React's server-action reply decoder reads typed-array references (`$A1`, `$o1`, ...) with
// `formData.get(id).arrayBuffer()` and never checks the entry exists, so a crafted multipart body
// that points at a missing (or string) field crashes with an unhandled TypeError. Multipart bodies
// are decoded while streaming, so a Blob sent after the part that references it is missing too.
// `$B` blob references are checked, but still surface as a 500. Next 16.5.2 / React 19.3.1 have
// the same code. React's encoder always appends a Blob before the part that references it.
const BACKING_BLOB_REFERENCE = /^\$[AOoUSsLlGgMmVB]/;
const MODEL_PART_KEY = /^\d+$/;

/** Returns the first `$<tag><id>` reference not backed by a Blob sent earlier in the body, if any. */
export function findMissingBlobReference(formData: FormData): string | undefined {
  // React reads the first field with a given name, so a later duplicate can't back a reference.
  const seenKeys = new Set<string>();
  const blobKeys = new Set<string>();
  let missing: string | undefined;
  for (const [key, value] of formData.entries()) {
    const isFirst = !seenKeys.has(key);
    seenKeys.add(key);
    if (typeof value !== "string") {
      if (isFirst) blobKeys.add(key);
      continue;
    }
    // Model parts use numeric keys; `<id>_<name>` fields of a FormData argument are copied verbatim.
    if (!MODEL_PART_KEY.test(key)) continue;
    try {
      JSON.parse(value, (_key, item: unknown) => {
        if (missing === undefined && typeof item === "string") {
          // Same id parsing as React, so "$o1F", "$o" and "$o1z" resolve to the field React reads.
          const id = String(parseInt(item.slice(2), 16));
          if (BACKING_BLOB_REFERENCE.test(item) && !blobKeys.has(id)) missing = item;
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
