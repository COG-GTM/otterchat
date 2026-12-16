// Postgres text/jsonb columns reject U+0000 ("invalid byte sequence for
// encoding UTF8: 0x00"), so user text must be stripped before it is persisted.
export function stripNulChars(text: string) {
  return text.replaceAll("\u0000", "");
}

export function normalizeUserMessageText(text: string | undefined) {
  return text === undefined ? "" : stripNulChars(text).trim();
}
