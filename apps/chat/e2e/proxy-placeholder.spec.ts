import { expect, test } from "@playwright/test";

// OTTERCHAT-36: a server-action POST to a literal `/chat/[id]` placeholder path made the PPR
// renderer throw an InvariantError (500). Only reproduces against a production build
// (`next start` or a Vercel preview), not `next dev`.
test.describe("proxy rejects literal dynamic-route placeholder paths", () => {
  test("server-action POST with next-resume to /chat/%5Bid%5D returns 404, not 500", async ({ request }) => {
    const response = await request.post("/chat/%5Bid%5D", {
      headers: { "next-action": "x", "next-resume": "1" },
      data: "x",
      maxRedirects: 0,
    });
    expect(response.status()).toBe(404);
  });

  test("server-action POST to /chat/%5Bid%5D without resume headers returns 404, not 500", async ({ request }) => {
    const response = await request.post("/chat/%5Bid%5D", {
      headers: { "next-action": "x" },
      data: "x",
      maxRedirects: 0,
    });
    expect(response.status()).toBe(404);
  });

  test("GET of a real-looking chat id still renders the chat page", async ({ request }) => {
    const response = await request.get("/chat/0b9f6a2e-1d7c-4a8e-9b1f-2c3d4e5f6a7b");
    expect(response.status()).toBe(200);
  });
});
