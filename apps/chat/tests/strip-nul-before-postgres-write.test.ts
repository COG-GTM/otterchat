import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { neon } from "@neondatabase/serverless";

import { stripNulFromJson, stripNulFromText } from "../lib/db/strip-nul.ts";

const NUL = "\u0000";

// The exact chat_event payload that failed in production (OTTERCHAT-2G).
const nulMessageCompletedEvent = {
  type: "message.completed",
  data: { message: `[x](<jav${NUL}ascript:x>)` },
};

function assertJsonbSafe(value: unknown) {
  const json = JSON.stringify(value);
  assert.ok(!json.includes(NUL), `raw U+0000 left in ${json}`);
  assert.ok(!json.includes("\\u0000"), `\\u0000 escape left in ${json}; Postgres jsonb rejects it`);
}

describe("stripNulFromJson removes U+0000 so Postgres jsonb accepts chat_event.event / chat.eve_session (OTTERCHAT-2G)", () => {
  it('turns the production message.completed event "[x](<jav\\u0000ascript:x>)" into a NUL-free value', () => {
    const stored = stripNulFromJson(nulMessageCompletedEvent);

    assert.deepEqual(stored, {
      type: "message.completed",
      data: { message: "[x](<javascript:x>)" },
    });
    assertJsonbSafe(stored);
  });

  it("does not mutate the caller's event object", () => {
    stripNulFromJson(nulMessageCompletedEvent);
    assert.equal(nulMessageCompletedEvent.data.message, `[x](<jav${NUL}ascript:x>)`);
  });

  it("strips U+0000 from strings nested inside objects and arrays", () => {
    const stored = stripNulFromJson({
      parts: [{ text: `a${NUL}b` }, [`c${NUL}`, { deep: { deeper: `${NUL}d` } }]],
    });

    assert.deepEqual(stored, { parts: [{ text: "ab" }, ["c", { deep: { deeper: "d" } }]] });
    assertJsonbSafe(stored);
  });

  it("strips U+0000 from object keys", () => {
    const stored = stripNulFromJson({ [`ke${NUL}y`]: { [`${NUL}inner`]: 1 } });

    assert.deepEqual(stored, { key: { inner: 1 } });
    assertJsonbSafe(stored);
  });

  it("strips U+0000 from eve session state", () => {
    const stored = stripNulFromJson({
      messages: [{ role: "user", content: [{ type: "text", text: `hi${NUL}` }] }],
      metadata: { [`title${NUL}`]: `t${NUL}itle` },
    });

    assert.deepEqual(stored, {
      messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
      metadata: { title: "title" },
    });
    assertJsonbSafe(stored);
  });

  it("strips multiple and adjacent U+0000 characters", () => {
    assert.equal(stripNulFromJson(`${NUL}${NUL}a${NUL}${NUL}${NUL}b${NUL}`), "ab");
    assert.equal(stripNulFromJson(NUL.repeat(5)), "");
  });

  it("leaves emoji, \\n, \\u0001 and other non-NUL characters unchanged", () => {
    const value = {
      emoji: "otter 🦦 ✨",
      escapes: "line\nbreak\ttab \u0001 \u001f \\u0000 literal",
      unicode: "日本語 é",
      numbers: [0, 1.5, -2],
      flags: [true, false, null],
    };

    assert.deepEqual(stripNulFromJson(value), value);
  });

  it("passes non-plain objects and primitives through unchanged", () => {
    const date = new Date(0);

    assert.equal(stripNulFromJson(date), date);
    assert.equal(stripNulFromJson(42), 42);
    assert.equal(stripNulFromJson(null), null);
    assert.equal(stripNulFromJson(undefined), undefined);
  });
});

describe("stripNulFromText removes U+0000 so Postgres text columns accept chat.title / chat.pending_user_message", () => {
  it("strips every U+0000 and keeps the rest of the string", () => {
    assert.equal(stripNulFromText(`jav${NUL}ascript${NUL}${NUL}:x 🦦\n\u0001`), "javascript:x 🦦\n\u0001");
  });
});

describe("Postgres accepts the stripped OTTERCHAT-2G event as jsonb", { skip: !process.env.DATABASE_URL && "DATABASE_URL not set" }, () => {
  it("rejects the raw event (reproduces the production error) but accepts the stripped one", async () => {
    const sql = neon(process.env.DATABASE_URL!);

    await assert.rejects(
      sql`select ${JSON.stringify(nulMessageCompletedEvent)}::jsonb as event`,
      /unsupported Unicode escape sequence/,
    );

    const rows = (await sql`select ${JSON.stringify(stripNulFromJson(nulMessageCompletedEvent))}::jsonb as event`) as {
      event: unknown;
    }[];
    assert.deepEqual(rows[0]?.event, {
      type: "message.completed",
      data: { message: "[x](<javascript:x>)" },
    });
  });
});

describe("chat query writers strip U+0000 before writing to Postgres (OTTERCHAT-2G)", () => {
  const source = readFileSync(new URL("../lib/db/queries.ts", import.meta.url), "utf8");

  function body(name: string) {
    const start = source.indexOf(`export async function ${name}(`);
    assert.notEqual(start, -1, `${name} not found in lib/db/queries.ts`);
    const next = source.indexOf("\nexport ", start + 1);
    const fn = source.slice(start, next === -1 ? undefined : next);
    // Skip the parameter list so a destructured `event,` param is not mistaken for a raw write.
    const signatureEnd = /^\}?\) \{$/m.exec(fn);
    assert.ok(signatureEnd, `${name} signature not found`);
    return fn.slice(signatureEnd.index);
  }

  it("lib/db/queries.ts imports the strip-nul helpers", () => {
    assert.match(
      source,
      /import\s*\{\s*stripNulFromJson\s*,\s*stripNulFromText\s*\}\s*from\s*["']@\/lib\/db\/strip-nul["']/,
    );
  });

  for (const name of ["saveChatSnapshot", "skipChatAuthorization", "appendChatEvent", "importChat"]) {
    it(`${name} writes chat_event.event through stripNulFromJson`, () => {
      const fn = body(name);
      assert.match(fn, /stripNulFromJson\(event\)/);
      assert.doesNotMatch(fn, /^\s*event,\s*$/m, `${name} writes a raw event`);
      assert.doesNotMatch(fn, /set:\s*\{\s*event\s*\}/, `${name} upserts a raw event`);
    });
  }

  for (const name of ["saveChatSnapshot", "saveChatSessionState", "skipChatAuthorization", "importChat"]) {
    it(`${name} writes chat.eve_session through stripNulFromJson`, () => {
      assert.match(body(name), /eveSession:\s*stripNulFromJson\(session\)/);
    });
  }

  for (const [name, arg] of [
    ["createChat", "pendingUserMessage"],
    ["markChatPendingMessage", "message"],
    ["importChat", "title"],
  ] as const) {
    it(`${name} strips U+0000 from ${arg} before writing chat text columns`, () => {
      assert.match(body(name), new RegExp(String.raw`stripNulFromText\(${arg}\)`));
    });
  }
});

describe("agent-chat sendMessage strips U+0000 so its settled message matches the stored pending message", () => {
  it("app/_components/agent-chat.tsx normalizes the message with stripNulFromText before trim", () => {
    const source = readFileSync(new URL("../app/_components/agent-chat.tsx", import.meta.url), "utf8");
    assert.match(source, /const message = stripNulFromText\(text\)\.trim\(\);/);
  });

  it("app/_components/session-chat-page.tsx clears a browser-stored pending message that only differs by U+0000", () => {
    const source = readFileSync(new URL("../app/_components/session-chat-page.tsx", import.meta.url), "utf8");
    assert.match(source, /stripNulFromText\(current\)\.trim\(\) === message/);
  });
});
