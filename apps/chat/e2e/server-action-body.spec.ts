import { expect, test, type Page } from "@playwright/test";

// Sentry OTTERCHAT-19 (and OTTERCHAT-16/1A): a fetch-style server-action POST whose body doesn't decode
// to an argument array crashed inside Next's action handler (`args.length` / `action.apply`) with a 500.
// Malformed bodies must be rejected with a 400 before they reach the action handler.

// Captures the id of a real server action by letting the home page start an anonymous chat, so the
// malformed requests below target an action that exists (unknown ids already 404 before the body is read).
async function captureRealServerAction(page: Page) {
  let actionId: string | undefined;
  let status: number | undefined;

  await page.route("**/chat/**", (route) => route.abort());
  await page.route("/", async (route) => {
    const request = route.request();
    const id = request.headers()["next-action"];
    if (request.method() !== "POST" || !id) return route.continue();
    actionId = id;
    const response = await route.fetch();
    status = response.status();
    await route.fulfill({ response });
  });

  // The composer is usable before the streamed bootstrap lands, and a send before then opens sign-in
  // instead of calling the action, so reload and resend until the action fires.
  await expect(async () => {
    await page.goto("/");
    const input = page.getByRole("textbox", { name: "Message eve" });
    await expect(input).toBeEnabled();
    await input.fill("hello");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect
      .poll(() => actionId, { message: "home page never called a server action", timeout: 10_000 })
      .toBeTruthy();
  }).toPass({ timeout: 60_000 });
  await expect.poll(() => status, { message: "server action never responded", timeout: 30_000 }).toBeDefined();

  return { actionId: actionId!, status: status! };
}

test.describe("server action request bodies", () => {
  // Cold preview deployments can take a while to serve the first action.
  test.describe.configure({ timeout: 120_000 });

  let actionId: string;

  test.beforeEach(async ({ page }) => {
    const { setupStatus } = await (await page.request.get("/api/bootstrap")).json();
    test.skip(
      !setupStatus?.appReady || setupStatus.authMode !== "neon",
      "needs Neon auth: only anonymous visitors call a server action (startAnonymousChatAction) from the home page",
    );
    const action = await captureRealServerAction(page);
    expect(action.status, "legitimate server action call from the client should succeed").toBe(200);
    actionId = action.actionId;
  });

  const postAction = (page: Page, body: string) =>
    page.request.post("/", {
      headers: { "Next-Action": actionId, "Content-Type": "text/plain;charset=UTF-8" },
      data: body,
      maxRedirects: 0,
    });

  for (const [name, body] of [
    ["`null` (OTTERCHAT-19: Cannot read properties of null (reading 'length'))", "null"],
    ["an empty body (OTTERCHAT-16: Unexpected end of JSON input)", ""],
    ["`not-json` (SyntaxError: not valid JSON)", "not-json"],
    ["a non-array JSON object `{}`", "{}"],
    ["a JSON primitive `1` (OTTERCHAT-1A: CreateListFromArrayLike called on non-object)", "1"],
  ] as const) {
    test(`Next-Action POST to / with ${name} is rejected with 400, not a 500`, async ({ page }) => {
      const response = await postAction(page, body);
      expect(response.status()).toBe(400);
    });
  }

  test("Next-Action POST to / with a valid JSON argument array still runs the action", async ({ page }) => {
    const response = await postAction(page, "[]");
    expect(response.status()).toBe(200);
  });

  test("multipart/form-data server action POST to / still runs the action", async ({ page }) => {
    const response = await page.request.post("/", {
      headers: { "Next-Action": actionId },
      multipart: { "0": "[]" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(200);
  });
});
