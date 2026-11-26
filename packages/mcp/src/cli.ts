#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLarkspurMcpServer } from "./server.js";

function parseArgs(argv: string[]): { projectPath?: string; skillDirs: string[] } {
  let projectPath: string | undefined;
  const skillDirs: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === "--project" || arg === "-p") && argv[i + 1]) {
      projectPath = argv[i + 1];
      i += 1;
    } else if (arg === "--skills" && argv[i + 1]) {
      skillDirs.push(argv[i + 1]);
      i += 1;
    }
  }
  return { projectPath, skillDirs };
}

async function main(): Promise<void> {
  const { projectPath, skillDirs } = parseArgs(process.argv.slice(2));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoSkills = path.resolve(here, "../../../skills");
  const { server, workspace } = createLarkspurMcpServer({
    projectPath,
    skillDirectories: [...skillDirs, repoSkills],
  });
  if (projectPath && !projectPath.toLowerCase().endsWith(".json")) {
    await workspace.loadFromFile(projectPath);
  }
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[larkspur-mcp] stdio MCP server connected");
}

main().catch((err) => {
  console.error("[larkspur-mcp] fatal:", err);
  process.exit(1);
});
