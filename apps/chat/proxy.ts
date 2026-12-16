import { NextResponse, type NextRequest } from "next/server";

import { isMalformedServerActionBody } from "@/lib/server-action-body";

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected. Server-action bodies that would crash React's decoder
// are rejected with a 400 instead of surfacing as unhandled 500s.
export async function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (method === "GET" || method === "HEAD") {
    return NextResponse.next();
  }

  if (headers.has("next-action")) {
    if (await isMalformedServerActionBody(request)) {
      return new NextResponse(null, { status: 400 });
    }
    return NextResponse.next();
  }

  if (method === "POST") {
    return NextResponse.redirect(request.url, 303);
  }

  return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
