// Next.js's default `serverActions.bodySizeLimit`; larger bodies are left for Next to reject with 413.
const ACTION_BODY_LIMIT_BYTES = 1024 * 1024;

// Next.js decodes a server-action body and calls `action.apply(null, args)` without checking that
// the decoded root is an array, so crafted bodies like `"x"`, `1` or `null` throw TypeErrors inside
// Next ("CreateListFromArrayLike called on non-object"). The client's `encodeReply` always sends the
// argument list as a JSON array: the whole body, or form field "0" for multipart bodies.
export async function hasActionArgumentList(request: Request) {
  const body = await readBodyWithinLimit(request.clone());
  if (body === "over-limit") {
    return true;
  }

  const contentType = request.headers.get("content-type") ?? "";
  const root = contentType.startsWith("multipart/form-data")
    ? (await new Response(body, { headers: { "content-type": contentType } }).formData().catch(() => null))?.get("0")
    : new TextDecoder().decode(body);

  if (typeof root !== "string") {
    return false;
  }

  try {
    return Array.isArray(JSON.parse(root));
  } catch {
    return false;
  }
}

async function readBodyWithinLimit(request: Request) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let read = await reader?.read(); read && !read.done; read = await reader?.read()) {
    size += read.value.byteLength;
    if (size > ACTION_BODY_LIMIT_BYTES) {
      // Not awaited: a cloned (tee'd) body's cancel only settles once the original is consumed too.
      void reader?.cancel();
      return "over-limit";
    }
    chunks.push(read.value);
  }
  return Buffer.concat(chunks);
}
