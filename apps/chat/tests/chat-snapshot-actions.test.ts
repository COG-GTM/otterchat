import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, describe, it } from "node:test";

type DbCall = { readonly name: string; readonly args: readonly unknown[] };

const calls: DbCall[] = [];
(globalThis as { __chatActionDbCalls?: DbCall[] }).__chatActionDbCalls = calls;

const queryNames = [
  "appendChatEvent",
  "clearChatPendingMessage",
  "createChat",
  "deleteChatForUser",
  "listChatsByUser",
  "markChatPendingMessage",
  "saveChatSnapshot",
  "saveChatSessionState",
  "skipChatAuthorization",
];

const toDataUrl = (source: string) =>
  `data:text/javascript,${encodeURIComponent(source)}`;

const moduleStubs: Record<string, string> = {
  "@/lib/chat/limits": new URL("../lib/chat/limits.ts", import.meta.url).href,
  "@/lib/db/queries": toDataUrl(
    queryNames
      .map(
        (name) =>
          `export async function ${name}(...args) { globalThis.__chatActionDbCalls.push({ name: ${JSON.stringify(name)}, args }); return { ok: true }; }`,
      )
      .join("\n"),
  ),
  "@/lib/session": toDataUrl(
    `export async function getServerViewer() { return { id: "user-1" }; }`,
  ),
  "@/lib/setup": toDataUrl(
    `export async function getSetupStatus() { return { storageMode: "database" }; }`,
  ),
};

register(
  toDataUrl(`
    const stubs = ${JSON.stringify(moduleStubs)};
    export async function resolve(specifier, context, next) {
      if (Object.hasOwn(stubs, specifier)) {
        return { shortCircuit: true, url: stubs[specifier] };
      }
      return next(specifier, context);
    }
  `),
);

const { saveChatSnapshotAction, skipChatAuthorizationAction } = await import(
  "../app/actions/chat.ts"
);

type SnapshotInput = Parameters<typeof saveChatSnapshotAction>[0];

const session = { id: "session-1" };
const validInput = { chatId: "chat-1", events: [], session };

const invalidInputs: ReadonlyArray<readonly [string, unknown, RegExp]> = [
  ["events is null (OTTERCHAT-1Y payload)", { chatId: "chat-1", events: null, session }, /events must be an array/],
  ["events is undefined", { chatId: "chat-1", session }, /events must be an array/],
  ["events is a non-array object", { chatId: "chat-1", events: { length: 1 }, session }, /events must be an array/],
  ["events is a string", { chatId: "chat-1", events: "[]", session }, /events must be an array/],
  ["input is null", null, /expected an object/],
  ["chatId is not a string", { chatId: 42, events: [], session }, /chatId must be a non-empty string/],
  ["session is missing", { chatId: "chat-1", events: [] }, /session is required/],
];

const actions = [
  ["saveChatSnapshotAction", saveChatSnapshotAction, "saveChatSnapshot"],
  ["skipChatAuthorizationAction", skipChatAuthorizationAction, "skipChatAuthorization"],
] as const;

for (const [actionName, action, queryName] of actions) {
  describe(`${actionName} input validation`, () => {
    beforeEach(() => {
      calls.length = 0;
    });

    for (const [label, input, message] of invalidInputs) {
      it(`rejects with a validation error and never touches the database when ${label}`, async () => {
        await assert.rejects(
          action(input as SnapshotInput),
          (error: unknown) =>
            error instanceof Error &&
            !(error instanceof TypeError) &&
            /^Invalid chat snapshot: /.test(error.message) &&
            message.test(error.message),
        );
        assert.deepEqual(calls, []);
      });
    }

    it(`passes a well-formed snapshot through to ${queryName} with the viewer's id`, async () => {
      await action(validInput as unknown as SnapshotInput);
      assert.deepEqual(calls, [
        { args: [{ ...validInput, userId: "user-1" }], name: queryName },
      ]);
    });
  });
}
