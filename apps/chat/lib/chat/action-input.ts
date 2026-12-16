import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

const MAX_DEPTH = 256;

export class ChatActionInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatActionInputError";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * True when `value` is plain JSON data (null, boolean, finite number, string,
 * array, plain object) with no cycles. Shared acyclic references are allowed
 * and validated once, so shared-reference DAGs are checked in linear time.
 */
export function isJsonPlainData(value: unknown): boolean {
  const ancestors = new Set<object>();
  const verified = new Set<object>();

  const visit = (node: unknown, depth: number): boolean => {
    if (node === null || typeof node === "string" || typeof node === "boolean") {
      return true;
    }
    if (typeof node === "number") {
      return Number.isFinite(node);
    }
    if (typeof node !== "object") {
      return false;
    }
    if (verified.has(node)) {
      return true;
    }
    if (depth > MAX_DEPTH || ancestors.has(node)) {
      return false;
    }

    const isArray = Array.isArray(node);
    if (!isArray && !isPlainObject(node)) {
      return false;
    }

    ancestors.add(node);
    const ok = isArray
      ? node.every((item) => visit(item, depth + 1))
      : Object.values(node).every((item) => item === undefined || visit(item, depth + 1));
    ancestors.delete(node);
    if (ok) {
      verified.add(node);
    }
    return ok;
  };

  return visit(value, 0);
}

const plainJsonObject = <T>(label: string) =>
  z.custom<T>((value) => isPlainObject(value) && isJsonPlainData(value), {
    message: `${label} must be a JSON-serializable plain object without circular references`,
  });

const chatId = z.string().min(1);
const event = plainJsonObject<HandleMessageStreamEvent>("event");
const events = z.array(event);
const session = plainJsonObject<SessionState>("session");

const snapshotInput = z.object({ chatId, events, session });
const appendEventInput = z.object({
  chatId,
  event,
  eventIndex: z.number().int().nonnegative(),
});
const sessionStateInput = z.object({ chatId, session });

function parse<T>(schema: z.ZodType<T>, input: unknown, action: string): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ChatActionInputError(`Invalid ${action} input: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function parseChatSnapshotInput(input: unknown) {
  return parse(snapshotInput, input, "chat snapshot");
}

export function parseAppendChatEventInput(input: unknown) {
  return parse(appendEventInput, input, "chat event");
}

export function parseChatSessionStateInput(input: unknown) {
  return parse(sessionStateInput, input, "chat session state");
}
