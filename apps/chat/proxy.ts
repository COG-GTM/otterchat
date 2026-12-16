import { NextResponse, type NextRequest } from "next/server";

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export async function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (method === "POST" && headers.has("next-action") && (await referencesMissingReplyPart(request))) {
    return new NextResponse("Malformed server action body.", {
      status: 400,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  if (method === "GET" || method === "HEAD" || headers.has("next-action")) {
    return NextResponse.next();
  }

  if (method === "POST") {
    return NextResponse.redirect(request.url, 303);
  }

  return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
}

// Next decodes server-action bodies with React's `decodeReply`, which resolves `$<hex id>`-style
// references against the request's parts (form fields named by decimal id) and, once every supplied
// part is read, rejects any still-missing one with an unhandled "Connection closed." 500
// (OTTERCHAT-1J). A text body is part 0 alone; a multipart body must carry each referenced part as a
// string field. The real client only references parts it sends. Urlencoded bodies are 404ed by Next
// without decoding, and undecodable JSON is a different failure, so both are left to Next.
async function referencesMissingReplyPart(request: NextRequest) {
  const contentType = request.headers.get("content-type");
  if (contentType === "application/x-www-form-urlencoded") {
    return false;
  }

  // First value per field name, like `FormData#get`, without its linear scan per lookup.
  const parts = new Map<string, FormDataEntryValue>();
  if (contentType?.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.clone().formData();
    } catch {
      return false;
    }
    for (const [name, value] of form) {
      if (!parts.has(name)) parts.set(name, value);
    }
  } else {
    // Decode like Next's `Buffer#toString("utf-8")`, which keeps a leading BOM (`text()` strips it).
    parts.set("0", new TextDecoder("utf-8", { ignoreBOM: true }).decode(await request.clone().arrayBuffer()));
  }

  const pending = [0];
  const visited = new Set<number>();
  while (pending.length > 0) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);

    const part = parts.get(String(id));
    if (typeof part !== "string") {
      return true;
    }

    let model: unknown;
    try {
      model = JSON.parse(part);
    } catch {
      return false;
    }

    const values = [model];
    while (values.length > 0) {
      const value = values.pop();
      if (typeof value === "string") {
        const referencedId = referencedPartId(value);
        if (referencedId !== undefined) pending.push(referencedId);
      } else if (value !== null && typeof value === "object") {
        for (const child of Object.values(value)) values.push(child);
      }
    }
  }
  return false;
}

// `$` tags React's reply decoder resolves without looking up a part by id (escaped strings, temporary
// references, FormData prefixes, scalars, typed arrays, blobs, streams). Every other `$` string is a
// part reference: `$@1`, `$h1`, `$Q1`, `$W1`, `$i1` (id after the tag) or `$1`/`$1:path` (id right
// after the `$`); React parses the id with `parseInt(..., 16)`, so garbage ids become `NaN`.
const NON_PART_REFERENCE_TAGS = new Set("$TKIN-uDnAOoUSsLlGgMmVBRrXx");
const TAGGED_PART_REFERENCES = new Set("@hQWi");

function referencedPartId(value: string) {
  if (value[0] !== "$") return undefined;
  const tag = value[1];
  if (tag !== undefined && NON_PART_REFERENCE_TAGS.has(tag)) return undefined;
  return Number.parseInt(value.slice(tag !== undefined && TAGGED_PART_REFERENCES.has(tag) ? 2 : 1), 16);
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
