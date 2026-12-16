export function assertJsonSerializable(value: unknown, label: string) {
  try {
    JSON.stringify(value);
  } catch {
    throw new Error(`Invalid chat ${label}: must be JSON-serializable.`);
  }
}
