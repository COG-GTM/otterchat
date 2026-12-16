import { NextResponse, type NextRequest } from "next/server";

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export async function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (method === "GET" || method === "HEAD") {
    return NextResponse.next();
  }

  if (headers.has("next-action")) {
    if (method === "POST" && !(await isDecodableServerActionBody(request))) {
      return new NextResponse("Malformed server action body.", {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    return NextResponse.next();
  }

  if (method === "POST") {
    return NextResponse.redirect(request.url, 303);
  }

  return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
}

// Non-multipart server-action bodies are React `encodeReply` strings, which are always JSON.
// Next's action handler `JSON.parse`s them and 500s on anything else (OTTERCHAT-16). It 404s
// urlencoded actions without reading the body, so those are left to Next too.
async function isDecodableServerActionBody(request: NextRequest) {
  const contentType = request.headers.get("content-type");
  if (
    contentType?.startsWith("multipart/form-data") ||
    contentType === "application/x-www-form-urlencoded"
  ) {
    return true;
  }
  try {
    // Decode like Next's `Buffer#toString("utf-8")`, which keeps a leading BOM (`text()` strips it).
    const body = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await request.clone().arrayBuffer());
    JSON.parse(body);
    return true;
  } catch {
    return false;
  }
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
