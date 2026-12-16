import { expect, test } from "@playwright/test";

// End-to-end check for OTTERCHAT-X: the real server (not just the proxy function) must answer a malformed
// Next-Router-State-Tree with a 400. Without `skipProxyUrlNormalize`, Next strips RSC headers before
// proxy.ts runs and the renderer throws "The router state header was sent but could not be parsed." (500).
const CHAT_PATH = "/chat/3f2b6c1e-8a4d-4f0e-9c7a-1b2d3e4f5a6b";

test.describe("router state tree header", () => {
  for (const [name, stateTree] of [
    ["non-JSON", "not-a-router-state"],
    ["broken URI encoding", "%E0%A4%A"],
    ["JSON with the wrong shape", encodeURIComponent(JSON.stringify({ children: [] }))],
  ]) {
    test(`RSC request to /chat/<id> with a ${name} router state tree gets 400, not a 500 render`, async ({ request }) => {
      // Redirects are followed, so a request the proxy lets through reaches the renderer with a matching `_rsc`
      // cache key; on the broken code that is the 500 from OTTERCHAT-X.
      const response = await request.get(CHAT_PATH, { headers: { RSC: "1", "Next-Router-State-Tree": stateTree } });
      expect(response.status()).toBe(400);
    });
  }

  test("RSC request to /chat/<id> with a valid router state tree is not rejected", async ({ request }) => {
    const stateTree = encodeURIComponent(JSON.stringify(["", { children: ["chat", {}] }]));
    const response = await request.get(CHAT_PATH, { headers: { RSC: "1", "Next-Router-State-Tree": stateTree } });
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/x-component");
  });
});
