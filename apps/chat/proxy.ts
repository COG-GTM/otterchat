import { NextResponse, type NextRequest } from "next/server";

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export async function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (method === "POST" && headers.has("next-action") && !(await hasArgumentListBody(request))) {
    return new NextResponse("Malformed server action arguments.", {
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

// Non-multipart server-action bodies are React `encodeReply` output for the argument list, which is
// always a top-level JSON array. Next passes whatever it decodes to `action.apply(null, args)`, so a
// primitive or null body throws an unhandled 500 (OTTERCHAT-1A, OTTERCHAT-19). Multipart bodies and
// urlencoded ones (which Next 404s without decoding) pass through untouched, as do bodies over Next's
// default 1 MB `serverActions.bodySizeLimit`, which Next rejects ("Body exceeded 1 MB limit") before
// decoding, as it did before this check.
const SERVER_ACTION_BODY_SIZE_LIMIT = 1024 * 1024;

async function hasArgumentListBody(request: NextRequest) {
  const contentType = request.headers.get("content-type");
  if (contentType?.startsWith("multipart/form-data") || contentType === "application/x-www-form-urlencoded") {
    return true;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.clone().body?.getReader();
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > SERVER_ACTION_BODY_SIZE_LIMIT) {
        void reader.cancel();
        return true;
      }
      chunks.push(value);
    }
    // Decode like Next's `Buffer#toString("utf-8")`, which keeps a leading BOM (`text()` strips it).
    const body = new TextDecoder("utf-8", { ignoreBOM: true }).decode(Buffer.concat(chunks));
    return Array.isArray(JSON.parse(body));
  } catch {
    return false;
  }
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
