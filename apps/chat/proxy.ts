import { NextResponse, type NextRequest } from "next/server";

// React's server-action decoder revives the JSON model recursively, so a deeply nested body
// overflows the stack with an unhandled 500 ("Maximum call stack size exceeded") before any
// action runs. It survives ~1000 levels; real otterchat action payloads stay far below this.
const MAX_ACTION_BODY_DEPTH = 256;

// Page routes only render for GET/HEAD and server-action POSTs (sent with a `Next-Action` header).
// Any other POST (e.g. scanners) would reach the PPR renderer as a no-JS form action, and on Vercel
// fails to resume the prerendered shell ("Couldn't find all resumable slots by key/index").
// A 303 turns those POSTs into GETs, so 307 redirects that preserve POST (e.g. to /auth/error)
// still land; other methods are rejected.
export async function proxy(request: NextRequest) {
  const { method, headers } = request;
  if (method === "POST" && headers.has("next-action") && (await shouldRejectActionBody(request))) {
    return new NextResponse("Server action payload is malformed or nested too deeply.", {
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

// Fetch actions send the JSON model as the body, or as multipart fields keyed by String(partId)
// ("0" is the root). Raw FormData values ride in "<partId>_<name>" fields, which are never parsed.
async function shouldRejectActionBody(request: NextRequest) {
  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.clone().formData();
    } catch {
      // Can't be checked, and Next's own client never sends multipart the platform can't parse.
      return true;
    }
    for (const [name, value] of form) {
      if (!name.includes("_") && typeof value === "string" && jsonDepthExceeds(value, MAX_ACTION_BODY_DEPTH)) {
        return true;
      }
    }
    return false;
  }

  return jsonDepthExceeds(await request.clone().text(), MAX_ACTION_BODY_DEPTH);
}

// Iterative scan for bracket depth outside JSON strings; malformed JSON is left to Next.
function jsonDepthExceeds(text: string, limit: number) {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "[" || char === "{") {
      if (++depth > limit) return true;
    } else if (char === "]" || char === "}") {
      depth--;
    }
  }
  return false;
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
