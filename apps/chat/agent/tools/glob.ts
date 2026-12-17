import { defineTool } from "eve/tools";
import { glob } from "eve/tools/defaults";
import { guardSandboxTool } from "@/lib/sandbox-tool-policy";

export default defineTool(guardSandboxTool(glob, { requireUserApproval: false }));
