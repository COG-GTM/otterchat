// Server actions decode React's reply format, which can carry self-references
// and non-JSON values. jsonb columns serialize with JSON.stringify, so reject
// anything it can't encode before it reaches the database.
export function assertJsonPayload(value: unknown, label: string) {
  try {
    JSON.stringify(value);
  } catch {
    throw new Error(`Invalid ${label}: expected plain JSON.`);
  }
}
