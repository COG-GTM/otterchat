import { NextResponse, type NextRequest } from "next/server";
import { parseAndValidateFlightRouterState } from "next/dist/server/app-render/parse-and-validate-flight-router-state.js";

// RSC requests carry the client router state in `Next-Router-State-Tree`. The renderer parses it with
// this same validator and throws on a malformed value, which surfaces as a 500 and a Sentry alert.
// A malformed header is a client error, so reject it with a 400.
function hasInvalidRouterStateTree(headers: Headers) {
  if (headers.get("rsc") !== "1") return false;
  const stateTree = headers.get("next-router-state-tree");
  if (stateTree === null) return false;
  try {
    parseAndValidateFlightRouterState(stateTree);
    return false;
  } catch {
    return true;
  }
}

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (method === "GET" || method === "HEAD" || headers.has("next-action")) {
    if (hasInvalidRouterStateTree(headers)) {
      return new NextResponse(null, { status: 400 });
    }
    return NextResponse.next();
  }

  if (method === "POST") {
    // skipProxyUrlNormalize leaves the internal `_rsc` cache key on request.url; keep it out of the redirect.
    const url = request.nextUrl.clone();
    url.searchParams.delete("_rsc");
    return NextResponse.redirect(url, 303);
  }

  return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
