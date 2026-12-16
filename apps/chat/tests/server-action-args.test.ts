import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hasActionArgumentList } from "../lib/server-action-args.ts";

function actionRequest(body: BodyInit, contentType?: string) {
  const headers = new Headers({ "next-action": "004a64cd3567f8cad6d234b111ce0fed0439875db3" });
  if (contentType) {
    headers.set("content-type", contentType);
  }
  return new Request("https://otterchat.test/index", { method: "POST", headers, body });
}

const TEXT = "text/plain;charset=UTF-8";

describe("hasActionArgumentList", () => {
  it("rejects the OTTERCHAT-1A/-19 payloads whose decoded root is not an array", async () => {
    for (const body of ['"x"', "1", "true", "{}", "null"]) {
      assert.equal(await hasActionArgumentList(actionRequest(body, TEXT)), false, `body ${body}`);
    }
  });

  it("rejects empty and malformed JSON bodies", async () => {
    for (const body of ["", "[", "not json"]) {
      assert.equal(await hasActionArgumentList(actionRequest(body, TEXT)), false, `body ${body}`);
    }
  });

  it("accepts argument lists the client's encodeReply sends", async () => {
    for (const body of ["[]", '[{"pendingUserMessage":"hi"}]', '["chat-1"]', '["$K1"]']) {
      assert.equal(await hasActionArgumentList(actionRequest(body, TEXT)), true, `body ${body}`);
    }
  });

  it("checks form field 0 for multipart action bodies", async () => {
    const valid = new FormData();
    valid.set("0", '[{"chatId":"c1"},"$K1"]');
    valid.set("1_file", new Blob(["x"]));
    assert.equal(await hasActionArgumentList(actionRequest(valid)), true);

    const nonArray = new FormData();
    nonArray.set("0", '"x"');
    assert.equal(await hasActionArgumentList(actionRequest(nonArray)), false);

    const missingRoot = new FormData();
    missingRoot.set("1", "[]");
    assert.equal(await hasActionArgumentList(actionRequest(missingRoot)), false);
  });

  it("rejects a multipart content type with an unparsable body", async () => {
    const request = actionRequest("[]", "multipart/form-data; boundary=nope");
    assert.equal(await hasActionArgumentList(request), false);
  });

  it("leaves bodies over Next's 1 MiB action limit unparsed for Next to reject", async () => {
    const oversized = `"${"x".repeat(1024 * 1024)}"`;
    const request = actionRequest(oversized, TEXT);
    assert.equal(await hasActionArgumentList(request), true);
    assert.equal((await request.text()).length, oversized.length);
  });

  it("leaves the original request body readable for Next.js", async () => {
    const request = actionRequest('["chat-1"]', TEXT);
    assert.equal(await hasActionArgumentList(request), true);
    assert.equal(await request.text(), '["chat-1"]');
  });
});
