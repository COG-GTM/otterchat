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
