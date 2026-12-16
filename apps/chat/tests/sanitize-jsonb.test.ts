import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { stripNulFromJsonb } from "../lib/db/sanitize-jsonb.ts";

interface CapturedWrite {
  readonly op: "insert" | "update";
  readonly values: Record<string, unknown>;
}

const capturedWrites: CapturedWrite[] = [];

const mockDb = {
  select() {
    return {
      from() {
        return {
          where() {
            return {
              orderBy() {
                return {
                  limit() {
                    return Promise.resolve([{ eventIndex: 0 }]);
                  },
                };
              },
              limit() {
                return Promise.resolve([{ id: "chat-1" }]);
              },
            };
          },
        };
      },
    };
  },
  insert() {
    return {
      values(values: Record<string, unknown> | readonly Record<string, unknown>[]) {
        const rows = Array.isArray(values) ? values : [values];
        for (const row of rows) {
          capturedWrites.push({ op: "insert", values: row });
        }
        return {
          returning() {
            return Promise.resolve([
              { id: "chat-1", title: "Test chat", updatedAt: new Date("2026-12-16T00:00:00.000Z") },
            ]);
          },
          onConflictDoUpdate() {
            return Promise.resolve();
          },
        };
      },
    };
  },
  update() {
    return {
      set(values: Record<string, unknown>) {
        capturedWrites.push({ op: "update", values });
        return {
          where() {
            return {
              returning() {
                return Promise.resolve([
                  {
                    id: "chat-1",
                    title: "Test chat",
                    updatedAt: new Date("2026-12-16T00:00:00.000Z"),
                  },
                ]);
              },
              then(
                onFulfilled?: ((value: undefined) => unknown) | null,
                onRejected?: ((reason: unknown) => unknown) | null,
              ) {
                return Promise.resolve(undefined).then(onFulfilled, onRejected);
              },
            };
          },
        };
      },
    };
  },
  delete() {
    return {
      where() {
        return Promise.resolve();
      },
    };
  },
};

(globalThis as Record<string, unknown>).__otterchatTestMockDb = mockDb;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/db/client") {
      return { shortCircuit: true, url: "mock:otterchat-db-client" };
    }
    if (specifier.startsWith("@/")) {
      const relative = specifier.slice(2);
      const url = new URL(`../${relative}.ts`, import.meta.url).href;
      return { shortCircuit: true, url };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:otterchat-db-client") {
      return {
        format: "module",
        shortCircuit: true,
        source: "export const db = globalThis.__otterchatTestMockDb;",
      };
    }
    return nextLoad(url, context);
  },
});

const queries = await import("../lib/db/queries.ts");

describe("stripNulFromJsonb", () => {
  it("strips NUL from eve session continuationToken so Postgres jsonb accepts it", () => {
    const dirtySession = {
      streamIndex: 0,
      continuationToken: "a\u0000b",
      sessionId: "wrun_fake_session",
    };

    const cleaned = stripNulFromJsonb(dirtySession);

    assert.deepEqual(cleaned, {
      streamIndex: 0,
      continuationToken: "ab",
      sessionId: "wrun_fake_session",
    });
    assert.equal(JSON.stringify(cleaned).includes("\\u0000"), false);
    assert.equal(JSON.stringify(cleaned).includes("\u0000"), false);
  });

  it("strips NUL recursively from nested objects and arrays", () => {
    const dirty = {
      outer: "x\u0000y",
      nested: {
        deep: "hello\u0000\u0000world",
        list: ["a\u0000", { item: "\u0000b" }, 42, null, true],
      },
    };

    const cleaned = stripNulFromJsonb(dirty);

    assert.deepEqual(cleaned, {
      outer: "xy",
      nested: {
        deep: "helloworld",
        list: ["a", { item: "b" }, 42, null, true],
      },
    });
    assert.equal(JSON.stringify(cleaned).includes("\\u0000"), false);
  });

  it("strips NUL from object keys as well as values", () => {
    const dirty = {
      ["tok\u0000en"]: "val\u0000ue",
      nested: { ["k\u0000ey"]: ["\u0000"] },
    };

    const cleaned = stripNulFromJsonb(dirty);

    assert.deepEqual(cleaned, {
      token: "value",
      nested: { key: [""] },
    });
    assert.equal(JSON.stringify(cleaned).includes("\\u0000"), false);
  });

  it("passes clean sessions, null, undefined, booleans, and numbers through unchanged", () => {
    const cleanSession = {
      streamIndex: 3,
      continuationToken: "clean_token_123",
      sessionId: "wrun_clean_session",
    };

    assert.deepEqual(stripNulFromJsonb(cleanSession), cleanSession);
    assert.equal(stripNulFromJsonb(null), null);
    assert.equal(stripNulFromJsonb(undefined), undefined);
    assert.equal(stripNulFromJsonb(0), 0);
    assert.equal(stripNulFromJsonb(42), 42);
    assert.equal(stripNulFromJsonb(false), false);
    assert.equal(stripNulFromJsonb("clean"), "clean");
  });

  it("memoizes shared object references so DAGs and cycles do not expand exponentially", () => {
    let dag: Record<string, unknown> = { continuationToken: "a\u0000b" };
    for (let i = 0; i < 30; i++) {
      dag = { left: dag, right: dag };
    }

    const cleanedDag = stripNulFromJsonb(dag);
    assert.equal(cleanedDag.left, cleanedDag.right);

    const cyclic: Record<string, unknown> = { token: "x\u0000y" };
    cyclic.self = cyclic;
    const cleanedCyclic = stripNulFromJsonb(cyclic);
    assert.equal(cleanedCyclic.token, "xy");
    assert.equal(cleanedCyclic.self, cleanedCyclic);
  });
});

describe("eveSession db write paths strip NUL before persisting to jsonb", () => {
  const dirtySession = {
    streamIndex: 0,
    continuationToken: "a\u0000b",
    sessionId: "wrun_fake_session",
  };
  const expectedCleanSession = {
    streamIndex: 0,
    continuationToken: "ab",
    sessionId: "wrun_fake_session",
  };

  it("saveChatSessionState passes a NUL-free eveSession to the db", async () => {
    capturedWrites.length = 0;

    await queries.saveChatSessionState({
      chatId: "chat-1",
      session: dirtySession,
      userId: "user-1",
    });

    const update = capturedWrites.find((w) => w.op === "update" && "eveSession" in w.values);
    assert.ok(update, "expected db.update(chat).set({ eveSession }) call");
    assert.deepEqual(update.values.eveSession, expectedCleanSession);
    assert.equal(JSON.stringify(update.values.eveSession).includes("\\u0000"), false);
  });

  it("importChat passes a NUL-free eveSession to the db", async () => {
    capturedWrites.length = 0;

    await queries.importChat("user-1", {
      events: [],
      session: dirtySession,
      title: "Imported chat",
    });

    const insert = capturedWrites.find((w) => w.op === "insert" && "eveSession" in w.values);
    assert.ok(insert, "expected db.insert(chat).values({ eveSession }) call");
    assert.deepEqual(insert.values.eveSession, expectedCleanSession);
    assert.equal(JSON.stringify(insert.values.eveSession).includes("\\u0000"), false);
  });

  it("skipChatAuthorization passes a NUL-free eveSession to the db", async () => {
    capturedWrites.length = 0;

    await queries.skipChatAuthorization({
      chatId: "chat-1",
      events: [{ type: "done" } as never],
      session: dirtySession,
      userId: "user-1",
    });

    const update = capturedWrites.find((w) => w.op === "update" && "eveSession" in w.values);
    assert.ok(update, "expected db.update(chat).set({ eveSession }) call");
    assert.deepEqual(update.values.eveSession, expectedCleanSession);
    assert.equal(JSON.stringify(update.values.eveSession).includes("\\u0000"), false);
  });

  it("saveChatSnapshot passes a NUL-free eveSession to the db", async () => {
    capturedWrites.length = 0;

    await queries.saveChatSnapshot({
      chatId: "chat-1",
      events: [],
      session: dirtySession,
      userId: "user-1",
    });

    const update = capturedWrites.find((w) => w.op === "update" && "eveSession" in w.values);
    assert.ok(update, "expected db.update(chat).set({ eveSession }) call");
    assert.deepEqual(update.values.eveSession, expectedCleanSession);
    assert.equal(JSON.stringify(update.values.eveSession).includes("\\u0000"), false);
  });
});
