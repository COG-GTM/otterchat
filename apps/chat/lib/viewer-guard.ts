export type UnauthenticatedResult = {
  readonly ok: false;
  readonly error: "unauthenticated";
};

export const SIGN_IN_REQUIRED_MESSAGE = "Sign in to continue.";

// Signed-out callers of database-backed server actions (expired session
// cookie, scripted POSTs) are an expected rejection, so return a result
// instead of throwing an unhandled 500 that reaches Sentry.
export async function guardDatabaseViewer<TViewer>(
  storageMode: string,
  loadViewer: () => Promise<TViewer | null>,
): Promise<{ readonly ok: true; readonly viewer: TViewer } | UnauthenticatedResult> {
  if (storageMode !== "database") {
    throw new Error("Database persistence is not enabled.");
  }

  const viewer = await loadViewer();

  if (!viewer) {
    return { ok: false, error: "unauthenticated" };
  }

  return { ok: true, viewer };
}

export function isUnauthenticatedResult(
  value: unknown,
): value is UnauthenticatedResult {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { ok?: unknown }).ok === false &&
    (value as { error?: unknown }).error === "unauthenticated"
  );
}

// Client-side: keep callers' existing error handling by rejecting locally.
export function unwrapAuthenticatedResult<T>(result: T | UnauthenticatedResult): T {
  if (isUnauthenticatedResult(result)) {
    throw new Error(SIGN_IN_REQUIRED_MESSAGE);
  }

  return result;
}
