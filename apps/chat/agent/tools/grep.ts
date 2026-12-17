import { defineTool } from "eve/tools";
import { grep } from "eve/tools/defaults";
import { guardSandboxTool } from "@/lib/sandbox-tool-policy";

export default defineTool(guardSandboxTool(grep, { requireUserApproval: false }));
