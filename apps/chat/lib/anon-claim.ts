export type AnonChatClaimUnauthenticated = {
  readonly ok: false;
  readonly error: "unauthenticated";
};

// Signed-out callers (expired session cookie, scripted POSTs) are an expected
// rejection, so return a result instead of throwing an unhandled 500.
export async function guardAnonChatClaim<TViewer>(
  storageMode: string,
  loadViewer: () => Promise<TViewer | null>,
): Promise<
  { readonly ok: true; readonly viewer: TViewer } | AnonChatClaimUnauthenticated
> {
  if (storageMode !== "database") {
    throw new Error("Database persistence is not enabled.");
  }

  const viewer = await loadViewer();

  if (!viewer) {
    return { ok: false, error: "unauthenticated" };
  }

  return { ok: true, viewer };
}
