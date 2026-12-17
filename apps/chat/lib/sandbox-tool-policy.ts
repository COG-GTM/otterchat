import type { ApprovalContext, ApprovalStatus } from "eve/tools";
import type { ToolDefinition } from "eve/tools/defaults";

type CallerAuth = ApprovalContext["session"]["auth"]["current"];

export const SIGNED_IN_REQUIRED_REASON =
  "Shell and file tools are only available in chats started by a signed-in user. Ask the user to sign in and start a new chat.";

// Allowlist: only a verified Neon Auth user may reach the sandbox. Anonymous
// cookie sessions, vercel-oidc, local-dev and missing auth are all denied.
export function isSignedInCaller(auth: CallerAuth | undefined): boolean {
  return (
    auth?.authenticator === "neon-auth" &&
    auth.attributes?.anonymous !== "true" &&
    !auth.principalId.startsWith("anon:")
  );
}

export function sandboxToolApproval(
  requireUserApproval: boolean,
): (ctx: Pick<ApprovalContext, "session">) => ApprovalStatus {
  return ({ session }) => {
    if (
      !isSignedInCaller(session.auth.current) ||
      !isSignedInCaller(session.auth.initiator)
    ) {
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
      if (
        !isSignedInCaller(ctx.session.auth.current) ||
        !isSignedInCaller(ctx.session.auth.initiator)
      ) {
        throw new Error(SIGNED_IN_REQUIRED_REASON);
      }

      return execute(input, ctx);
    },
  };
}
