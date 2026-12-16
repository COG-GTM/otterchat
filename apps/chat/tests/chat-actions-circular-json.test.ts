import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// OTTERCHAT-26 / OTTERCHAT-27: crafted server-action payloads decoded into cyclic
// objects reached drizzle's jsonb `JSON.stringify` and 500'd with an unhandled
// "TypeError: Converting circular structure to JSON".

type Persisted = { readonly fn: string; readonly json: string };

const store = globalThis as typeof globalThis & { __chatActionDbWrites?: Persisted[] };

// Stand-ins for the server-only modules app/actions/chat.ts imports. The query
// stubs serialize jsonb values the way drizzle's pg-core jsonb column does.
const STUBS: Record<string, string> = {
  "@/lib/db/queries": `
    const record = (fn, value) => {
      const json = JSON.stringify(value);
      globalThis.__chatActionDbWrites.push({ fn, json });
    };
    export async function appendChatEvent({ event }) { record("appendChatEvent", event); }
    export async function saveChatSnapshot({ events, session }) {
      for (const event of events) record("saveChatSnapshot.event", event);
      record("saveChatSnapshot.session", session);
    }
    export async function skipChatAuthorization({ chatId, events, session }) {
      for (const event of events) record("skipChatAuthorization.event", event);
      record("skipChatAuthorization.session", session);
      return { chat: { id: chatId, title: "t", updatedAt: "" }, eventCount: events.length, eventIndex: 0 };
    }
    export async function saveChatSessionState({ session }) { record("saveChatSessionState", session); }
    export async function createChat() {}
    export async function clearChatPendingMessage() {}
    export async function deleteChatForUser() {}
    export async function listChatsByUser() { return []; }
    export async function markChatPendingMessage() {}
  `,
  "@/lib/session": `export async function getServerViewer() { return { id: "user-1" }; }`,
  "@/lib/setup": `export async function getSetupStatus() { return { storageMode: "database" }; }`,
};

const appRoot = fileURLToPath(new URL("../", import.meta.url));

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) {
      return { shortCircuit: true, url: `stub:${specifier}` };
    }
    if (specifier.startsWith("@/")) {
      return nextResolve(pathToFileURL(`${appRoot}${specifier.slice(2)}.ts`).href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("stub:")) {
      return { format: "module", shortCircuit: true, source: STUBS[url.slice("stub:".length)] };
    }
    return nextLoad(url, context);
  },
});

const {
  appendChatEventAction,
  saveChatSessionStateAction,
  saveChatSnapshotAction,
  skipChatAuthorizationAction,
} = await import("../app/actions/chat.ts");

// Loosely typed handles so tests can pass the malformed payloads a scanner sends.
const actions = {
  appendChatEvent: appendChatEventAction as (input: unknown) => Promise<unknown>,
  saveChatSessionState: saveChatSessionStateAction as (input: unknown) => Promise<unknown>,
  saveChatSnapshot: saveChatSnapshotAction as (input: unknown) => Promise<unknown>,
  skipChatAuthorization: skipChatAuthorizationAction as (input: unknown) => Promise<unknown>,
};

const chatId = "d92ba275-6aba-44f0-bd3c-2351c653b67f";
const validEvent = { data: { text: "hi" }, type: "message.delta" };
const validSession = { sessionId: "session-1", streamIndex: 1 };

/** An array whose index 0 is the array itself ("index 0 closes the circle"). */
function selfContainingArray() {
  const array: unknown[] = [];
  array.push(array);
  return array;
}

/** The exact shape from the Vercel log: Object --property 'self'--> Array --index 0--> itself. */
function objectWithSelfArray() {
  return { self: selfContainingArray() };
}

function cyclicEvent() {
  return { data: objectWithSelfArray(), type: "message.delta" };
}

function writes() {
  return store.__chatActionDbWrites ?? [];
}

async function assertRejectsAsNonSerializable(promise: Promise<unknown>) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof Error, "expected an Error");
    assert.ok(
      !(error instanceof TypeError),
      `expected a handled validation error, got unhandled ${error.name}: ${error.message}`,
    );
    assert.match(error.message, /JSON-serializable/);
    return true;
  });
  assert.deepEqual(writes(), [], "nothing may be written to the database for a rejected payload");
}

beforeEach(() => {
  store.__chatActionDbWrites = [];
});

describe("appendChatEventAction rejects non-JSON-serializable events before the DB (OTTERCHAT-26)", () => {
  it("rejects an event object whose `self` property is an array containing itself at index 0", async () => {
    await assertRejectsAsNonSerializable(
      actions.appendChatEvent({ chatId, event: objectWithSelfArray(), eventIndex: 0 }),
    );
  });

  it("rejects an event that is itself a self-containing array", async () => {
    await assertRejectsAsNonSerializable(
      actions.appendChatEvent({ chatId, event: selfContainingArray(), eventIndex: 0 }),
    );
  });

  it("rejects a stream event with a cycle nested in its data", async () => {
    await assertRejectsAsNonSerializable(
      actions.appendChatEvent({ chatId, event: cyclicEvent(), eventIndex: 0 }),
    );
  });

  it("rejects an event containing a BigInt (also throws in JSON.stringify)", async () => {
    await assertRejectsAsNonSerializable(
      actions.appendChatEvent({ chatId, event: { data: { n: BigInt(1) }, type: "x" }, eventIndex: 0 }),
    );
  });

  it("still persists a valid event", async () => {
    assert.deepEqual(await actions.appendChatEvent({ chatId, event: validEvent, eventIndex: 0 }), { ok: true });
    assert.deepEqual(writes(), [{ fn: "appendChatEvent", json: JSON.stringify(validEvent) }]);
  });
});

describe("saveChatSnapshotAction rejects non-JSON-serializable events[] / session before the DB (OTTERCHAT-26)", () => {
  it("rejects a cyclic event nested after valid events in events[] without writing the valid ones", async () => {
    await assertRejectsAsNonSerializable(
      actions.saveChatSnapshot({ chatId, events: [validEvent, cyclicEvent()], session: validSession }),
    );
  });

  it("rejects a self-containing array as an events[] entry", async () => {
    await assertRejectsAsNonSerializable(
      actions.saveChatSnapshot({ chatId, events: [selfContainingArray()], session: validSession }),
    );
  });

  it("rejects a cyclic session without writing the (valid) events first", async () => {
    await assertRejectsAsNonSerializable(
      actions.saveChatSnapshot({ chatId, events: [validEvent], session: objectWithSelfArray() }),
    );
  });

  it("still persists a valid snapshot", async () => {
    assert.deepEqual(
      await actions.saveChatSnapshot({ chatId, events: [validEvent], session: validSession }),
      { ok: true },
    );
    assert.equal(writes().length, 2);
  });
});

describe("skipChatAuthorizationAction rejects non-JSON-serializable events[] / session before the DB (OTTERCHAT-26)", () => {
  it("rejects a cyclic event nested in events[]", async () => {
    await assertRejectsAsNonSerializable(
      actions.skipChatAuthorization({ chatId, events: [validEvent, cyclicEvent()], session: validSession }),
    );
  });

  it("rejects a cyclic session", async () => {
    await assertRejectsAsNonSerializable(
      actions.skipChatAuthorization({ chatId, events: [validEvent], session: objectWithSelfArray() }),
    );
  });

  it("still persists valid authorization events and session", async () => {
    const result = (await actions.skipChatAuthorization({
      chatId,
      events: [validEvent],
      session: validSession,
    })) as { eventCount: number };
    assert.equal(result.eventCount, 1);
    assert.equal(writes().length, 2);
  });
});

describe("saveChatSessionStateAction rejects a non-JSON-serializable session before the DB (OTTERCHAT-26)", () => {
  it("rejects a session whose `self` property is a self-containing array", async () => {
    await assertRejectsAsNonSerializable(
      actions.saveChatSessionState({ chatId, session: objectWithSelfArray() }),
    );
  });

  it("rejects a session that is a self-containing array", async () => {
    await assertRejectsAsNonSerializable(
      actions.saveChatSessionState({ chatId, session: selfContainingArray() }),
    );
  });

  it("still persists a valid session", async () => {
    assert.deepEqual(await actions.saveChatSessionState({ chatId, session: validSession }), { ok: true });
    assert.deepEqual(writes(), [{ fn: "saveChatSessionState", json: JSON.stringify(validSession) }]);
  });
});
