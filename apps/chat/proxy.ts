import { NextResponse, type NextRequest } from "next/server";

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export async function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (method === "POST" && headers.has("next-action") && !(await isDecodableActionBody(request))) {
    return new NextResponse("Malformed server action request.", {
      status: 400,
      headers: { "Content-Type": "text/plain" },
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

// Next decodes server-action bodies with JSON.parse unless they are multipart (busboy) or exactly
// urlencoded (404 without decoding), and answers a junk body with an unhandled 500 SyntaxError.
async function isDecodableActionBody(request: NextRequest) {
  const contentType = request.headers.get("content-type");
  if (contentType?.startsWith("multipart/form-data") || contentType === "application/x-www-form-urlencoded") {
    return true;
  }

  const body = await request.arrayBuffer();
  // Next rejects bodies over its 1 MB server-action limit itself ("Body exceeded 1 MB limit"), so skip parsing them.
  if (body.byteLength > 1024 * 1024) {
    return true;
  }

  try {
    // Next decodes with Buffer#toString, which keeps a leading BOM that JSON.parse rejects.
    JSON.parse(new TextDecoder("utf-8", { ignoreBOM: true }).decode(body));
    return true;
  } catch {
    return false;
  }
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
