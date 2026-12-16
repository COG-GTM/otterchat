// React's server action reply decoder throws these when a POST carries a
// malformed or crafted Flight payload (e.g. a `$B` reference to a non-Blob
// form field). The request is rejected before any action runs, so they are
// client-input noise from scanners/fuzzers, not app bugs. "Connection closed."
// is deliberately absent: it also fires on legitimate aborted uploads.
const MALFORMED_ACTION_PAYLOAD_MESSAGES = [
  "Referenced Blob is not a Blob.",
  "Invalid forward reference.",
  "Invalid reference.",
  "Invalid Map initializer.",
  "Invalid Set initializer.",
  "Invalid Iterator initializer.",
  "Invalid data for bytes stream.",
];

export const MALFORMED_ACTION_PAYLOAD_ERRORS: RegExp[] = MALFORMED_ACTION_PAYLOAD_MESSAGES.map(
  (message) => new RegExp(`^(?:Error: )?${message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
);
