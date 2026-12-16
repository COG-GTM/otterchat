// React Flight resolves typed-array references ("$A1", "$o2", ...) in a multipart server-action
// body with `formData.get(id).arrayBuffer()`, without checking that the referenced field exists or
// is a Blob. On Node, Next decodes the body as it streams (decodeReplyFromBusboy), so a model is
// resolved as soon as its field arrives and the Blob must come earlier in the body; React's client
// always appends it first. A crafted body crashes the action with an unhandled TypeError (500).
// Mirrors the tags and id parsing in react-server-dom's parseModelString.
const TYPED_ARRAY_REFERENCE = /^\$[AOoUSsLlGgMmV]/;

export function hasInvalidTypedArrayReference(formData: FormData): boolean {
  const seenKeys = new Set<string>();
  const blobKeys = new Set<string>();
  for (const [key, value] of formData) {
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      if (value instanceof Blob) blobKeys.add(key);
    }
    // `_`-prefixed fields hold raw FormData argument entries ("$K"), not Flight models.
    if (typeof value !== "string" || key.startsWith("_")) continue;
    let model: unknown;
    try {
      model = JSON.parse(value);
    } catch {
      continue;
    }
    const pending = [model];
    while (pending.length > 0) {
      const node = pending.pop();
      if (typeof node === "string") {
        if (TYPED_ARRAY_REFERENCE.test(node) && !blobKeys.has(String(parseInt(node.slice(2), 16)))) {
          return true;
        }
      } else if (node !== null && typeof node === "object") {
        for (const child of Object.values(node)) pending.push(child);
      }
    }
  }
  return false;
}

export async function isMalformedServerActionBody(request: Request): Promise<boolean> {
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) return false;
  let formData: FormData;
  try {
    formData = await request.clone().formData();
  } catch {
    return false;
  }
  return hasInvalidTypedArrayReference(formData);
}
