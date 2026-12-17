import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  SIGNED_IN_REQUIRED_REASON,
  guardSandboxTool,
  isSignedInCaller,
  sandboxToolApproval,
} from "../lib/sandbox-tool-policy.ts";

const signedIn = {
  attributes: { email: "user@example.com", name: "User" },
  authenticator: "neon-auth",
  issuer: "neon-auth",
  principalId: "user-123",
  principalType: "user",
  subject: "user@example.com",
};

const anonymous = {
  attributes: { anonymous: "true" },
  authenticator: "anonymous",
  issuer: "eve-chat-template",
  principalId: "anon:00000000-0000-0000-0000-000000000000",
  principalType: "user",
  subject: "anon:00000000-0000-0000-0000-000000000000",
};

const localDev = { ...signedIn, authenticator: "local-dev", principalId: "local-dev" };
const vercelOidc = { ...signedIn, authenticator: "vercel-oidc", principalId: "vercel" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sessionOf(current: unknown, initiator: unknown = current): any {
  return { auth: { current, initiator } };
}

const DENIED = { type: "denied", reason: SIGNED_IN_REQUIRED_REASON };

describe("isSignedInCaller", () => {
  it("accepts a Neon Auth user", () => {
    assert.equal(isSignedInCaller(signedIn as never), true);
  });

  it("rejects anonymous, local-dev, vercel-oidc and missing callers", () => {
    for (const auth of [anonymous, localDev, vercelOidc, null, undefined]) {
      assert.equal(isSignedInCaller(auth as never), false);
    }
  });

  it("rejects neon-auth callers carrying anonymous markers", () => {
    assert.equal(
      isSignedInCaller({ ...signedIn, attributes: { anonymous: "true" } } as never),
      false,
    );
    assert.equal(isSignedInCaller({ ...signedIn, principalId: "anon:x" } as never), false);
  });
});

describe("sandboxToolApproval", () => {
  it("denies anonymous callers before any tool runs", () => {
    assert.deepEqual(sandboxToolApproval(true)({ session: sessionOf(anonymous) }), DENIED);
    assert.deepEqual(sandboxToolApproval(false)({ session: sessionOf(anonymous) }), DENIED);
  });

  it("denies a signed-in turn on a session an anonymous caller started", () => {
    assert.deepEqual(
      sandboxToolApproval(true)({ session: sessionOf(signedIn, anonymous) }),
      DENIED,
    );
  });

  it("requires per-call user approval for signed-in bash/write_file", () => {
    assert.equal(sandboxToolApproval(true)({ session: sessionOf(signedIn) }), "user-approval");
  });

  it("lets signed-in users read without a prompt", () => {
    assert.equal(sandboxToolApproval(false)({ session: sessionOf(signedIn) }), "not-applicable");
  });
});

describe("guardSandboxTool", () => {
  const calls: unknown[] = [];
  const fakeTool = {
    description: "fake",
    inputSchema: {},
    execute: (input: unknown) => {
      calls.push(input);
      return "ran";
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const guarded = guardSandboxTool(fakeTool as any, { requireUserApproval: true });

  it("refuses to execute for anonymous callers even if approval is bypassed", () => {
    assert.throws(
      () => guarded.execute({ command: "id" }, { session: sessionOf(anonymous) } as never),
      new RegExp(SIGNED_IN_REQUIRED_REASON.slice(0, 20)),
    );
    assert.equal(calls.length, 0);
  });

  it("executes for signed-in callers", () => {
    assert.equal(guarded.execute({ command: "id" }, { session: sessionOf(signedIn) } as never), "ran");
    assert.equal(calls.length, 1);
  });
});

describe("agent/tools overrides", () => {
  const cases = [
    ["bash", "bash", true],
    ["write_file", "writeFile", true],
    ["read_file", "readFile", false],
    ["glob", "glob", false],
    ["grep", "grep", false],
  ] as const;

  for (const [file, exportName, requireUserApproval] of cases) {
    it(`replaces eve's default ${file} with a guarded tool`, () => {
      const source = readFileSync(new URL(`../agent/tools/${file}.ts`, import.meta.url), "utf8");
      assert.match(source, new RegExp(`import \\{ ${exportName} \\} from "eve/tools/defaults"`));
      assert.match(
        source,
        new RegExp(
          `defineTool\\(guardSandboxTool\\(${exportName}, \\{ requireUserApproval: ${requireUserApproval} \\}\\)\\)`,
        ),
      );
    });
  }
});
