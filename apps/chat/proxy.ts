import { NextResponse, type NextRequest } from "next/server";

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export async function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (headers.has("next-action")) {
    if (method === "POST" && !(await hasDecodableActionBody(request))) {
      return new NextResponse("Malformed server action request body.", { status: 400 });
    }
    return NextResponse.next();
  }

  if (method === "GET" || method === "HEAD") {
    return NextResponse.next();
  }

  if (method === "POST") {
    return NextResponse.redirect(request.url, 303);
  }

  return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
}

// Non-multipart fetch actions carry the `encodeReply` string of the argument list, which is always a
// JSON array. Next passes whatever it decodes straight to `action.apply`, so `null`, objects, or
// unparseable bodies crash its action handler with a 500. Proxy request bodies are buffered, so
// reading a clone here leaves the body intact for the action handler.
async function hasDecodableActionBody(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  if (
    contentType.startsWith("multipart/form-data") ||
    contentType === "application/x-www-form-urlencoded"
  ) {
    return true;
  }

  try {
    return Array.isArray(JSON.parse(await request.clone().text()));
  } catch {
    return false;
  }
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
