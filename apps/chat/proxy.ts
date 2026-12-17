import { NextResponse, type NextRequest } from "next/server";

// A path segment that is a literal dynamic-route placeholder (e.g. `/chat/[id]` or `/chat/%5Bid%5D`)
// never names a real page. Next treats it as a fallback-shell request, and a server-action POST to
// it makes the renderer throw "postponed state should not be provided when fallback params are
// provided" (a 500), so reject it before it reaches the page.
function hasPlaceholderSegment(pathname: string) {
  return pathname.split("/").some((segment) => {
    try {
      segment = decodeURIComponent(segment);
    } catch {
      return false;
    }
    return segment.startsWith("[") && segment.endsWith("]");
  });
}

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (hasPlaceholderSegment(request.nextUrl.pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  if (method === "GET" || method === "HEAD" || headers.has("next-action")) {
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
