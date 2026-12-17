import { defineTool } from "eve/tools";
import { bash } from "eve/tools/defaults";
import { guardSandboxTool } from "@/lib/sandbox-tool-policy";

export default defineTool(guardSandboxTool(bash, { requireUserApproval: true }));
