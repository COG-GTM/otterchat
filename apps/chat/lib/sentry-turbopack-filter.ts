// Turbopack's browser runtime throws `params.otherChunks is not iterable` when
// `globalThis.TURBOPACK.push()` receives a malformed `[script, params]` pair.
// Shipped chunks never do that; when every non-runtime caller frame is
// `<anonymous>` the push came from eval'd code (DevTools console, browser
// automation, extensions), so the report is noise rather than an app bug.

type SentryStackFrame = {
  filename?: string;
  abs_path?: string;
  function?: string;
  lineno?: number;
};

type SentryEventLike = {
  exception?: {
    values?: Array<{
      type?: string;
      value?: string;
      stacktrace?: { frames?: SentryStackFrame[] };
    }>;
  };
};

const OTHER_CHUNKS_NOT_ITERABLE = /\botherChunks is not iterable$/;

// Eval'd code reports `<anonymous>:line:col`; native frames such as
// `Array.forEach (<anonymous>)` share the filename but carry no line number.
function isEvaluatedCodeFrame(frame: SentryStackFrame): boolean {
  return frame.filename === "<anonymous>" && frame.lineno !== undefined;
}

function isTurbopackRuntimeFrame(frame: SentryStackFrame): boolean {
  const location = frame.abs_path ?? frame.filename ?? "";
  return (
    location.startsWith("[turbopack]") ||
    location.startsWith("turbopack://") ||
    /\/_next\/static\/chunks\/turbopack-[^/]*\.js(?:[?#]|$)/.test(location) ||
    (frame.function ?? "").includes("registerChunk")
  );
}

export function isAnonymousTurbopackChunkPushError(event: SentryEventLike): boolean {
  const exceptions = event.exception?.values ?? [];
  return exceptions.length > 0 && exceptions.every((exception) => {
    if (exception.type !== "TypeError") return false;
    if (!OTHER_CHUNKS_NOT_ITERABLE.test(exception.value ?? "")) return false;

    const frames = exception.stacktrace?.frames ?? [];
    if (!frames.some(isTurbopackRuntimeFrame)) return false;

    const callerFrames = frames.filter((frame) => !isTurbopackRuntimeFrame(frame));
    return (
      callerFrames.length > 0 &&
      callerFrames.every(isEvaluatedCodeFrame)
    );
  });
}
