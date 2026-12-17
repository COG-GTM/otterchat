import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  SIGNED_IN_REQUIRED_REASON,
  guardSandboxTool,
  isSignedInCaller,
  sandboxToolApproval,
} from "../lib/sandbox-tool-policy.ts";

const anonymousCaller = {
  attributes: { anonymous: "true" },
  authenticator: "anonymous",
  issuer: "eve-chat-template",
  principalId: "anon:00000000-0000-4000-8000-000000000000",
  principalType: "user",
  subject: "anon:00000000-0000-4000-8000-000000000000",
};

const signedInCaller = {
  attributes: {},
  authenticator: "neon-auth",
  issuer: "neon-auth",
  principalId: "user-123",
  principalType: "user",
  subject: "user-123",
};

const unauthenticatedCaller = {
  attributes: {},
  authenticator: "none",
  principalId: "anonymous",
  principalType: "anonymous",
};

function sessionFor(current: unknown) {
  return { session: { auth: { current, initiator: current } } } as never;
}

describe("isSignedInCaller", () => {
  it("rejects anonymous cookie sessions, unauthenticated callers, and missing auth", () => {
    assert.equal(isSignedInCaller(anonymousCaller as never), false);
    assert.equal(isSignedInCaller(unauthenticatedCaller as never), false);
    assert.equal(isSignedInCaller(null), false);
    assert.equal(isSignedInCaller(undefined), false);
  });

  it("rejects callers from other authenticators such as Vercel OIDC", () => {
    assert.equal(
      isSignedInCaller({ ...signedInCaller, authenticator: "vercel-oidc" } as never),
      false,
    );
  });

  it("rejects eve's localDev identity, which loopback-proxied requests receive without signing in", () => {
    assert.equal(
      isSignedInCaller({
        attributes: {},
        authenticator: "local-dev",
        principalId: "local-dev",
        principalType: "local-dev",
      } as never),
      false,
    );
  });

  it("rejects a neon-auth caller that still carries anonymous markers", () => {
    assert.equal(
      isSignedInCaller({ ...signedInCaller, attributes: { anonymous: "true" } } as never),
      false,
    );
    assert.equal(
      isSignedInCaller({ ...signedInCaller, principalId: "anon:x" } as never),
      false,
    );
  });

  it("accepts signed-in neon-auth users", () => {
    assert.equal(isSignedInCaller(signedInCaller as never), true);
  });
});

describe("sandboxToolApproval", () => {
  it("denies anonymous callers before any approval prompt", () => {
    for (const requireUserApproval of [true, false]) {
      assert.deepEqual(sandboxToolApproval(requireUserApproval)(sessionFor(anonymousCaller)), {
        type: "denied",
        reason: SIGNED_IN_REQUIRED_REASON,
      });
    }
  });

  it("requires per-call user approval for signed-in users when configured", () => {
    assert.equal(sandboxToolApproval(true)(sessionFor(signedInCaller)), "user-approval");
    assert.equal(sandboxToolApproval(false)(sessionFor(signedInCaller)), "not-applicable");
  });
});

describe("guardSandboxTool", () => {
  it("refuses to execute for anonymous callers even if approval is bypassed", async () => {
    let ran = false;
    const tool = guardSandboxTool(
      {
        execute: () => {
          ran = true;
          return "uid=1001(vercel-sandbox)";
        },
      } as never,
      { requireUserApproval: true },
    );

    await assert.rejects(
      async () => tool.execute({} as never, sessionFor(anonymousCaller)),
      new RegExp(SIGNED_IN_REQUIRED_REASON),
    );
    assert.equal(ran, false);
  });

  it("executes for signed-in callers", async () => {
    const tool = guardSandboxTool(
      { execute: () => "ok" } as never,
      { requireUserApproval: true },
    );

    assert.equal(await tool.execute({} as never, sessionFor(signedInCaller)), "ok");
  });
});

describe("agent/tools overrides eve's sandbox tools with the guard", () => {
  const tools = [
    ["bash", "bash", true],
    ["write_file", "writeFile", true],
    ["read_file", "readFile", false],
    ["glob", "glob", false],
    ["grep", "grep", false],
  ] as const;

  for (const [file, exportName, requireUserApproval] of tools) {
    it(`agent/tools/${file}.ts wraps eve's ${exportName} with guardSandboxTool`, () => {
      const url = new URL(`../agent/tools/${file}.ts`, import.meta.url);
      assert.ok(existsSync(url), `agent/tools/${file}.ts must override eve's default ${file} tool`);
      const source = readFileSync(url, "utf8");
      assert.match(
        source,
        new RegExp(String.raw`import\s*\{\s*${exportName}\s*\}\s*from\s*["']eve/tools/defaults["']`),
      );
      assert.match(
        source,
        new RegExp(
          String.raw`guardSandboxTool\(\s*${exportName}\s*,\s*\{\s*requireUserApproval:\s*${requireUserApproval}\s*\}\s*\)`,
        ),
      );
    });
  }
});
