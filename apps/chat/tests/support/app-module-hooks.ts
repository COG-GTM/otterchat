import { statSync } from "node:fs";
import type { ResolveHook } from "node:module";
import { fileURLToPath } from "node:url";

// Resolves the `@/*` tsconfig alias (and extensionless app imports) for
// `node --test`, and swaps server-only dependencies for ./fake-server-deps.ts.
const appRoot = new URL("../../", import.meta.url);
const fakeServerDeps = new URL("./fake-server-deps.ts", import.meta.url).href;
const fakedSpecifiers = new Set(["@/lib/db/client", "@/lib/session", "@/lib/setup"]);

function resolveAppFile(base: URL) {
  for (const suffix of ["", ".ts", ".tsx", "/index.ts"]) {
    const candidate = new URL(`${base.href}${suffix}`);

    if (statSync(fileURLToPath(candidate), { throwIfNoEntry: false })?.isFile()) {
      return candidate.href;
    }
  }

  return null;
}

export const resolve: ResolveHook = (specifier, context, nextResolve) => {
  if (fakedSpecifiers.has(specifier)) {
    return { shortCircuit: true, url: fakeServerDeps };
  }

  if (specifier.startsWith("@/")) {
    const url = resolveAppFile(new URL(specifier.slice(2), appRoot));

    if (url) {
      return { shortCircuit: true, url };
    }
  }

  return nextResolve(specifier, context);
};
