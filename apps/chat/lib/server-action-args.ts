// Next.js decodes a server-action body and calls `action.apply(null, args)` without checking that
// the decoded root is an array, so crafted bodies like `"x"`, `1` or `null` throw TypeErrors inside
// Next ("CreateListFromArrayLike called on non-object"). The client's `encodeReply` always sends the
// argument list as a JSON array: the whole body, or form field "0" for multipart bodies.
export async function hasActionArgumentList(request: Request) {
  const body = request.clone();
  const root = request.headers.get("content-type")?.startsWith("multipart/form-data")
    ? (await body.formData().catch(() => null))?.get("0")
    : await body.text();

  if (typeof root !== "string") {
    return false;
  }

  try {
    return Array.isArray(JSON.parse(root));
  } catch {
    return false;
  }
}
