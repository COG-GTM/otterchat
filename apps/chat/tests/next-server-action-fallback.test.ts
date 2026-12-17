import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";

// OTTERCHAT-36: Next.js < 16.4.0 throws "postponed state should not be provided when fallback
// params are provided" when a server action POST resumes the PPR shell of /chat/[id] with an
// unresolved (placeholder) param, which Vercel sends in minimal mode.

const appDir = path.join(import.meta.dirname, "..");
const require = createRequire(path.join(appDir, "package.json"));

function parseVersion(version: string) {
  return version.split("-")[0].split(".").map(Number);
}

describe("next version", () => {
  it("is at least 16.4.0, where server actions on PPR fallback routes no longer throw", () => {
    const { version } = require("next/package.json") as { version: string };
    const [major, minor] = parseVersion(version);
    assert.ok(major > 16 || (major === 16 && minor >= 4), `next ${version} is older than 16.4.0`);
  });
});

const buildIdPath = path.join(appDir, ".next", "BUILD_ID");
const hasBuild = existsSync(buildIdPath);

async function getFreePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

describe("server action POST resuming /chat/[id]", { skip: !hasBuild && "run `pnpm build` first" }, () => {
  let baseUrl = "";
  let serverOutput = "";
  let server: ReturnType<typeof spawn> | undefined;
  let actionId = "";

  before(async () => {
    const manifest = JSON.parse(
      readFileSync(path.join(appDir, ".next", "server", "server-reference-manifest.json"), "utf8"),
    ) as { node: Record<string, unknown> };
    actionId = Object.keys(manifest.node)[0];
    assert.ok(actionId, "expected at least one server action in the build");

    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], {
      cwd: appDir,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    server.stdout?.on("data", (chunk) => (serverOutput += chunk));
    server.stderr?.on("data", (chunk) => (serverOutput += chunk));

    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      try {
        await fetch(baseUrl, { method: "HEAD" });
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    throw new Error(`next start did not come up:\n${serverOutput}`);
  });

  after(() => {
    server?.kill();
  });

  async function postResumedAction(chatPath: string) {
    const before = serverOutput.length;
    const response = await fetch(`${baseUrl}${chatPath}`, {
      method: "POST",
      headers: {
        "content-type": "text/plain;charset=UTF-8",
        "next-action": actionId,
        "next-resume": "1",
      },
      body: "[]",
    });
    const body = await response.text();
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { response, body, logs: serverOutput.slice(before) };
  }

  it("does not hit the Next.js postponed-state invariant for a placeholder [id]", async () => {
    const { response, body, logs } = await postResumedAction("/chat/[id]");
    assert.doesNotMatch(logs, /postponed state should not be provided/);
    assert.equal(response.headers.get("content-type"), "text/x-component");
    assert.match(body, /^0:\{"a":/);
  });

  it("does not hit the invariant for a concrete chat id", async () => {
    const { response, body, logs } = await postResumedAction("/chat/00000000-0000-4000-8000-000000000000");
    assert.doesNotMatch(logs, /postponed state should not be provided/);
    assert.equal(response.headers.get("content-type"), "text/x-component");
    assert.match(body, /^0:\{"a":/);
  });
});
