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
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    return modelDepthExceeds(new Map([["0", await request.clone().text()]]), MAX_ACTION_BODY_DEPTH);
  }

  let form: FormData;
  try {
    form = await request.clone().formData();
  } catch {
    // Can't be checked, and Next's own client never sends multipart the platform can't parse.
    return true;
  }
  const models = new Map<string, string>();
  for (const [name, value] of form) {
    if (!name.includes("_") && typeof value === "string") models.set(name, value);
  }
  return modelDepthExceeds(models, MAX_ACTION_BODY_DEPTH);
}

type ModelScan = { depth: number; refs: [depth: number, key: string][] };

// React revives a "$<hex>" string (optionally after a one-character type tag) by recursing into
// the multipart field String(parseInt(hex, 16)) on the same stack, so a model's effective depth is
// its bracket depth plus that of every field it references. Iterative, so the check can't overflow.
function modelDepthExceeds(models: Map<string, string>, limit: number) {
  const scans = new Map<string, ModelScan>();
  for (const [key, text] of models) {
    const scan = scanModel(text, limit);
    if (!scan) return true;
    scans.set(key, scan);
  }

  const totals = new Map<string, number>();
  for (const root of scans.keys()) {
    if (totals.has(root)) continue;
    const stack: [key: string, nextRef: number][] = [[root, 0]];
    const onStack = new Set([root]);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const scan = scans.get(frame[0])!;
      const ref = scan.refs[frame[1]]?.[1];
      if (ref !== undefined) {
        frame[1]++;
        if (scans.has(ref) && !totals.has(ref) && !onStack.has(ref)) {
          stack.push([ref, 0]);
          onStack.add(ref);
        }
        continue;
      }
      let depth = scan.depth;
      for (const [at, key] of scan.refs) depth = Math.max(depth, at + (totals.get(key) ?? 0));
      if (depth > limit) return true;
      totals.set(frame[0], depth);
      onStack.delete(frame[0]);
      stack.pop();
    }
  }
  return false;
}

// Scans bracket depth outside JSON strings and collects "$..." references; malformed JSON is left
// to Next. Returns null as soon as the bracket depth alone exceeds the limit.
function scanModel(text: string, limit: number): ModelScan | null {
  const scan: ModelScan = { depth: 0, refs: [] };
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      const start = i;
      while (++i < text.length && text[i] !== '"') {
        if (text[i] === "\\") i++;
      }
      let value = text.slice(start + 1, i);
      if (value.includes("\\")) {
        try {
          value = JSON.parse(`"${value}"`);
        } catch {}
      }
      if (value[0] === "$" && value[1] !== "$") {
        scan.refs.push([depth, String(parseInt(value.slice(1), 16))], [depth, String(parseInt(value.slice(2), 16))]);
      }
    } else if (char === "[" || char === "{") {
      if (++depth > limit) return null;
      scan.depth = Math.max(scan.depth, depth);
    } else if (char === "]" || char === "}") {
      depth--;
    }
  }
  return scan;
}

export const config = {
  matcher: ["/", "/index", "/chat/:path*", "/auth/:path*", "/sentry-example-page"],
};
