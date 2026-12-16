import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, describe, it } from "node:test";

type DbCall = { readonly fn: string; readonly args: unknown };

const dbCalls: DbCall[] = [];
(globalThis as { __chatLengthTestDbCalls?: DbCall[] }).__chatLengthTestDbCalls = dbCalls;

const STUB_PREFIX = "stub:chat-length-test/";
const stubSources: Record<string, string> = {
  "@/lib/db/queries": `
    const calls = globalThis.__chatLengthTestDbCalls;
    const record = (fn) => async (...args) => {
      calls.push({ fn, args });
      return { id: "chat-1", title: "New chat", updatedAt: new Date(0) };
    };
    export const appendChatEvent = record("appendChatEvent");
    export const clearChatPendingMessage = record("clearChatPendingMessage");
    export const createChat = record("createChat");
    export const deleteChatForUser = record("deleteChatForUser");
    export const listChatsByUser = record("listChatsByUser");
    export const markChatPendingMessage = record("markChatPendingMessage");
    export const saveChatSnapshot = record("saveChatSnapshot");
    export const saveChatSessionState = record("saveChatSessionState");
    export const skipChatAuthorization = record("skipChatAuthorization");
  `,
  "@/lib/session": `
    export async function getServerViewer() {
      return { email: "test@example.com", id: "user-1", image: null, name: "Test" };
    }
  `,
  "@/lib/setup": `
    export async function getSetupStatus() {
      return { appReady: true, authMode: "local-dev", storageMode: "database" };
    }
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in stubSources) {
      return { shortCircuit: true, url: `${STUB_PREFIX}${specifier}` };
    }
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith(STUB_PREFIX)) {
      return {
        format: "module",
        shortCircuit: true,
        source: stubSources[url.slice(STUB_PREFIX.length)],
      };
    }
    return nextLoad(url, context);
  },
});

const { createChatAction, markChatPendingMessageAction } = await import(
  "../app/actions/chat.ts"
);

const LIMIT_ERROR = `Messages must be ${(8000).toLocaleString()} characters or fewer.`;

const actionPaths = [
  {
    name: "createChatAction",
    dbFn: "createChat",
    run: (message: string) => createChatAction({ pendingUserMessage: message }),
  },
  {
    name: "markChatPendingMessageAction",
    dbFn: "markChatPendingMessage",
    run: (message: string) => markChatPendingMessageAction({ chatId: "chat-1", message }),
  },
] as const;

for (const { name, dbFn, run } of actionPaths) {
  describe(`${name} message length validation`, () => {
    beforeEach(() => {
      dbCalls.length = 0;
    });

    async function expectRejected(message: string) {
      const result = await run(message);
      assert.deepEqual(result, { error: LIMIT_ERROR, ok: false });
      assert.deepEqual(dbCalls, [], `${name} must not write to the database`);
    }

    async function expectAccepted(message: string) {
      const result = await run(message);
      assert.deepEqual(result, {
        chat: { id: "chat-1", title: "New chat", updatedAt: new Date(0) },
        ok: true,
      });
      assert.deepEqual(
        dbCalls.map((call) => call.fn),
        [dbFn],
      );
    }

    it("returns a validation error instead of throwing for 8,001 characters", async () => {
      await assert.doesNotReject(() => run("a".repeat(8001)));
      dbCalls.length = 0;
      await expectRejected("a".repeat(8001));
    });

    it("returns a validation error for a far-over-limit message without writing to the database", async () => {
      await expectRejected("a".repeat(50_000));
    });

    it("accepts a message of exactly 8,000 characters", async () => {
      await expectAccepted("a".repeat(8000));
    });

    it("counts emoji by code point, accepting 8,000 emoji (16,000 UTF-16 units)", async () => {
      const message = "🦦".repeat(8000);
      assert.equal(message.length, 16_000);
      await expectAccepted(message);
    });

    it("rejects 8,001 emoji without throwing", async () => {
      await expectRejected("🦦".repeat(8001));
    });

    it("ignores surrounding whitespace when counting at the 8,000 boundary", async () => {
      await expectAccepted(`  \n${"a".repeat(8000)}\t  `);
    });

    it("still rejects 8,001 characters once surrounding whitespace is trimmed", async () => {
      await expectRejected(`  ${"a".repeat(8001)}  `);
    });
  });
}
