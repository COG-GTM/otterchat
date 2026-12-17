import { defineTool } from "eve/tools";
import { writeFile } from "eve/tools/defaults";
import { guardSandboxTool } from "@/lib/sandbox-tool-policy";

export default defineTool(guardSandboxTool(writeFile, { requireUserApproval: true }));
