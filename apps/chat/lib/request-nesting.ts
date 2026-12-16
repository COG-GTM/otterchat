// React decodes server-action arguments recursively, so a body nested a few thousand levels deep
// overflows the stack (RangeError) before the action runs. Real payloads stay far below this.
export const MAX_SERVER_ACTION_NESTING_DEPTH = 512;

export function exceedsNestingDepth(body: string, maxDepth: number) {
  let depth = 0;
  let inString = false;

  for (let i = 0; i < body.length; i++) {
    const char = body[i];

    if (inString) {
      if (char === "\\") {
        i++;
      } else if (char === '"') {
        inString = false;
      }
    } else if (char === '"') {
      inString = true;
    } else if (char === "[" || char === "{") {
      if (++depth > maxDepth) {
        return true;
      }
    } else if ((char === "]" || char === "}") && depth > 0) {
      depth--;
    }
  }

  return false;
}

// Multipart action bodies are decoded field by field, so each field is checked on its own; scanning the
// raw body would let a stray quote in one field hide brackets in the next.
export async function isServerActionBodyTooDeep(request: Request, maxDepth = MAX_SERVER_ACTION_NESTING_DEPTH) {
  const copy = request.clone();
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

  if (!contentType.startsWith("multipart/form-data")) {
    return exceedsNestingDepth(await copy.text(), maxDepth);
  }

  let form: FormData;
  try {
    form = await copy.formData();
  } catch {
    return true;
  }

  for (const value of form.values()) {
    if (typeof value === "string" && exceedsNestingDepth(value, maxDepth)) {
      return true;
    }
  }

  return false;
}
