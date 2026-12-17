import { defineTool } from "eve/tools";
import { readFile } from "eve/tools/defaults";
import { guardSandboxTool } from "@/lib/sandbox-tool-policy";

export default defineTool(guardSandboxTool(readFile, { requireUserApproval: false }));
