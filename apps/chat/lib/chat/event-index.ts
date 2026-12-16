const MAX_POSTGRES_INTEGER = 2_147_483_647;

export async function resolveEventIndex(
  requestedIndex: unknown,
  loadLastEventIndex: () => Promise<number | null | undefined>,
): Promise<number> {
  if (
    typeof requestedIndex === "number" &&
    Number.isInteger(requestedIndex) &&
    requestedIndex >= 0 &&
    requestedIndex <= MAX_POSTGRES_INTEGER
  ) {
    return requestedIndex;
  }

  return ((await loadLastEventIndex()) ?? -1) + 1;
}
