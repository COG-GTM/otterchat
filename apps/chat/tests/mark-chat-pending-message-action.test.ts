import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, describe, it } from "node:test";

// Server actions import `@/` aliased modules and the database layer, which plain
// `node --test` cannot resolve. Map `@/` to the app root and stub the auth/setup/db
// modules so the real action body runs without a database.
const appRoot = new URL("../", import.meta.url);
const stubs: Record<string, string> = {
  "@/lib/setup": `export async function getSetupStatus() { return { storageMode: "database" }; }`,
  "@/lib/session": `export async function getServerViewer() { return { id: "user-1" }; }`,
  "@/lib/db/queries": `
    const fn = (name) => async (args) => { globalThis.__dbCalls.push({ name, args }); return { ok: true }; };
    export const appendChatEvent = fn("appendChatEvent");
    export const clearChatPendingMessage = fn("clearChatPendingMessage");
    export const createChat = fn("createChat");
    export const deleteChatForUser = fn("deleteChatForUser");
    export const listChatsByUser = fn("listChatsByUser");
    export const markChatPendingMessage = fn("markChatPendingMessage");
    export const saveChatSnapshot = fn("saveChatSnapshot");
    export const saveChatSessionState = fn("saveChatSessionState");
    export const skipChatAuthorization = fn("skipChatAuthorization");
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in stubs) {
      return { url: `stub:${specifier}`, shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`${specifier.slice(2)}.ts`, appRoot).href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("stub:")) {
      return { format: "module", source: stubs[url.slice(5)], shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const dbCalls: { name: string; args: unknown }[] = [];
(globalThis as { __dbCalls?: typeof dbCalls }).__dbCalls = dbCalls;

const { markChatPendingMessageAction } = await import("../app/actions/chat.ts");

type ActionInput = Parameters<typeof markChatPendingMessageAction>[0];
const callWith = (input: unknown) => markChatPendingMessageAction(input as ActionInput);

const validationError = (error: unknown) => {
  assert.ok(error instanceof Error);
  assert.ok(!(error instanceof TypeError), `expected a validation Error, got TypeError: ${error.message}`);
  assert.match(error.message, /Invalid pending message/);
  return true;
};

describe("markChatPendingMessageAction input validation", () => {
  beforeEach(() => {
    dbCalls.length = 0;
  });

  it("rejects null input with a validation error instead of a TypeError (OTTERCHAT-1S)", async () => {
    await assert.rejects(callWith(null), validationError);
    assert.equal(dbCalls.length, 0);
  });

  it("rejects undefined input with a validation error", async () => {
    await assert.rejects(callWith(undefined), validationError);
    assert.equal(dbCalls.length, 0);
  });

  it("rejects non-object input with a validation error", async () => {
    await assert.rejects(callWith("hello"), validationError);
    assert.equal(dbCalls.length, 0);
  });

  it("rejects a numeric message with a validation error", async () => {
    await assert.rejects(callWith({ chatId: "chat-1", message: 42 }), validationError);
    assert.equal(dbCalls.length, 0);
  });

  it("rejects an object message with a validation error", async () => {
    await assert.rejects(callWith({ chatId: "chat-1", message: { text: "hi" } }), validationError);
    assert.equal(dbCalls.length, 0);
  });

  it("rejects input with a missing chatId", async () => {
    await assert.rejects(callWith({ message: "hello" }), validationError);
    assert.equal(dbCalls.length, 0);
  });

  it("rejects input with a non-string chatId", async () => {
    await assert.rejects(callWith({ chatId: 123, message: "hello" }), validationError);
    assert.equal(dbCalls.length, 0);
  });

  it("persists a valid { chatId, message } pending message for the signed-in viewer", async () => {
    await callWith({ chatId: "chat-1", message: "hello" });
    assert.deepEqual(dbCalls, [
      {
        name: "markChatPendingMessage",
        args: { chatId: "chat-1", message: "hello", userId: "user-1" },
      },
    ]);
  });

  it("still enforces the message length limit for valid input", async () => {
    await assert.rejects(
      callWith({ chatId: "chat-1", message: "a".repeat(8001) }),
      /characters or fewer/,
    );
    assert.equal(dbCalls.length, 0);
  });
});
