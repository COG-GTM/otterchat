import { expect, test, type Page } from "@playwright/test";

// After signing in, AgentChatShell claims the anonymous browser chat and
// router.replace()s to the claimed chat. If the post-sign-in page load is
// /chat/<anonChatId>, the signed-in server render calls notFound() for that
// browser-only id inside the hidden ExistingChat Suspense boundary. React
// streams it as an errored boundary ($RX with digest NEXT_HTTP_ERROR_FALLBACK;404)
// and the client throws React #419 ("The server could not finish this Suspense
// boundary"), which Sentry reports as a hydration error (OTTERCHAT-P).

const ANON_CHAT_ID_KEY = "eve-chat-template:anon-chat-id";
const CHATS_KEY = "eve-chat-template:chats";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

type Recorder = {
  readonly documents: { url: string; body: Promise<string> }[];
  readonly hydrationErrors: string[];
};

function recordPage(page: Page): Recorder {
  const recorder: Recorder = { documents: [], hydrationErrors: [] };
  const hydrationError =
    /react\.dev\/errors\/(418|419|422|423|425)|could not finish this Suspense boundary|Hydration failed|does not match server-rendered HTML/i;

  page.on("response", (response) => {
    if (response.request().resourceType() === "document") {
      recorder.documents.push({
        url: response.url(),
        body: response.text().catch(() => ""),
      });
    }
  });
  page.on("console", (message) => {
    if (message.type() === "error" && hydrationError.test(message.text())) {
      recorder.hydrationErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => {
    if (hydrationError.test(error.message)) {
      recorder.hydrationErrors.push(error.message);
    }
  });

  return recorder;
}

async function seedAnonChat(page: Page, { withSession }: { readonly withSession: boolean }) {
  const anonChatId = crypto.randomUUID();

  await page.evaluate(
    ({ anonChatId, chatsKey, anonKey, withSession }) => {
      localStorage.setItem(anonKey, anonChatId);
      localStorage.setItem(
        chatsKey,
        JSON.stringify({
          version: 1,
          chats: [
            {
              id: anonChatId,
              events: [],
              pendingUserMessage: null,
              session: withSession ? { e2e: true } : undefined,
              title: "Anonymous chat",
              updatedAt: new Date().toISOString(),
            },
          ],
        }),
      );
    },
    { anonChatId, anonKey: ANON_CHAT_ID_KEY, chatsKey: CHATS_KEY, withSession },
  );

  return anonChatId;
}

// Polled across the post-sign-in full page load, which destroys the execution context.
function storedAnonChatId(page: Page) {
  return page
    .evaluate((key) => localStorage.getItem(key), ANON_CHAT_ID_KEY)
    .catch(() => "navigating");
}

async function signUpThroughModal(page: Page) {
  // The button is server-rendered before the shell hydrates; retry until the modal opens.
  await expect(async () => {
    await page.getByRole("button", { name: "Log In", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("button", { name: "New here? Create an account" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("e2e claim");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(`e2e-claim-${crypto.randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("e2e-Passw0rd!-claim");
  await page.getByRole("button", { name: "Create account" }).click();
}

async function expectNoErroredSuspenseBoundaries(recorder: Recorder) {
  const errored: string[] = [];

  for (const document of recorder.documents) {
    const body = await document.body;

    if (body.includes("$RX(") || body.includes("NEXT_HTTP_ERROR_FALLBACK;404")) {
      errored.push(new URL(document.url).pathname);
    }
  }

  expect(errored, "post-sign-in page loads must not stream a server-errored Suspense boundary").toEqual([]);
  expect(recorder.hydrationErrors).toEqual([]);
}

test.describe("anonymous chat claim after sign-in", () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    // Fetch in the page so a failure can't log the preview bypass cookie (APIRequestContext call logs include it).
    const setupStatus = await page.evaluate(async () => {
      const response = await fetch("/api/bootstrap");
      const { setupStatus } = (await response.json()) as {
        setupStatus: { appReady: boolean; authMode: string };
      };
      return setupStatus;
    });
    test.skip(
      setupStatus.authMode !== "neon" || !setupStatus.appReady,
      "anonymous chat claim needs a ready Neon Auth + database deployment",
    );
  });

  test("signing in from the anonymous chat page claims it without a React #419 hydration error", async ({
    page,
  }) => {
    const anonChatId = await seedAnonChat(page, { withSession: true });
    await page.goto(`/chat/${anonChatId}`);
    const recorder = recordPage(page);

    await signUpThroughModal(page);

    await expect(page).toHaveURL(new RegExp(`/chat/(?!${anonChatId})${UUID}$`), {
      timeout: 30_000,
    });
    await expect
      .poll(() => storedAnonChatId(page))
      .toBeNull();
    await expectNoErroredSuspenseBoundaries(recorder);
  });

  test("signing in from an anonymous chat page with no session clears it without a React #419 hydration error", async ({
    page,
  }) => {
    const anonChatId = await seedAnonChat(page, { withSession: false });
    await page.goto(`/chat/${anonChatId}`);
    const recorder = recordPage(page);

    await signUpThroughModal(page);

    await expect
      .poll(() => storedAnonChatId(page), {
        timeout: 30_000,
      })
      .toBeNull();
    await expectNoErroredSuspenseBoundaries(recorder);
    await expect(page).toHaveURL(/\/$/);
  });

  test("signing in from the home page with a stored anonymous chat claims it and stays on home", async ({
    page,
  }) => {
    const anonChatId = await seedAnonChat(page, { withSession: true });
    await page.reload();
    const recorder = recordPage(page);

    await signUpThroughModal(page);

    await expect
      .poll(() => storedAnonChatId(page), {
        timeout: 30_000,
      })
      .toBeNull();
    // The claimed chat reaches the sidebar right before any redirect would be requested; give one a moment to land.
    await expect(page.locator(`a[href^="/chat/"]:not([href="/chat/${anonChatId}"])`).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(/\/$/);
    await expectNoErroredSuspenseBoundaries(recorder);
  });
});
