import type { ApprovalContext, ApprovalStatus } from "eve/tools";
import type { ToolDefinition } from "eve/tools/defaults";

type SessionAuthContext = ApprovalContext["session"]["auth"]["current"];

const SIGNED_IN_AUTHENTICATORS: ReadonlySet<string> = new Set(["neon-auth", "local-dev"]);

export const SIGNED_IN_REQUIRED_REASON =
  "Shell and file tools are only available to signed-in users. Ask the user to sign in.";

export function isSignedInCaller(auth: SessionAuthContext | undefined): boolean {
  return (
    auth != null &&
    SIGNED_IN_AUTHENTICATORS.has(auth.authenticator) &&
    auth.attributes?.anonymous !== "true" &&
    !auth.principalId.startsWith("anon:")
  );
}

export function sandboxToolApproval(
  requireUserApproval: boolean,
): (ctx: Pick<ApprovalContext, "session">) => ApprovalStatus {
  return ({ session }) => {
    if (!isSignedInCaller(session.auth.current)) {
      return { type: "denied", reason: SIGNED_IN_REQUIRED_REASON };
    }

    return requireUserApproval ? "user-approval" : "not-applicable";
  };
}

export function guardSandboxTool(
  tool: ToolDefinition,
  options: { readonly requireUserApproval: boolean },
): ToolDefinition {
  const { execute } = tool;

  return {
    ...tool,
    approval: sandboxToolApproval(options.requireUserApproval),
    execute(input, ctx) {
      if (!isSignedInCaller(ctx.session.auth.current)) {
        throw new Error(SIGNED_IN_REQUIRED_REASON);
      }

      return execute(input, ctx);
    },
  };
}
