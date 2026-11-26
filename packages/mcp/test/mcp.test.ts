import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createDemoProject } from "@larkspur/ir";
import { createLarkspurMcpServer } from "@larkspur/mcp";

describe("@larkspur/mcp", () => {
  it("exposes resources, tools, and prompts end-to-end over MCP transport", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "larkspur-mcp-test-"));
    const projectFile = path.join(tmpDir, "demo.larkspur.json");
    const bundleFile = path.join(tmpDir, "out.larkjob.json");
    fs.writeFileSync(projectFile, JSON.stringify(createDemoProject(), null, 2), "utf8");

    const { server } = createLarkspurMcpServer({ projectPath: projectFile });
    const client = new Client({ name: "larkspur-test-client", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    // 1. Resources
    const resources = await client.listResources();
    const uris = resources.resources.map((r) => r.uri);
    expect(uris).toContain("larkspur://project/current");
    expect(uris).toContain("larkspur://targets");

    const compiledResource = await client.readResource({ uri: "larkspur://compiled/minimax-h3" });
    const compiledJson = JSON.parse(
      "text" in compiledResource.contents[0] ? compiledResource.contents[0].text : "{}",
    ) as { targetId: string; segments: unknown[] };
    expect(compiledJson.targetId).toBe("minimax-h3");
    expect(compiledJson.segments).toHaveLength(2);

    // 2. Tools: compile for generic target & inspect AI context
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toContain("larkspur_compile_project");
    expect(tools.tools.map((t) => t.name)).toContain("larkspur_get_ai_context");

    const genericCompile = await client.callTool({
      name: "larkspur_compile_project",
      arguments: { targetId: "generic-cinematic" },
    });
    const genericText = (genericCompile.content as Array<{ type: string; text: string }>)[0].text;
    const genericParsed = JSON.parse(genericText) as { targetId: string; segments: unknown[] };
    expect(genericParsed.targetId).toBe("generic-cinematic");

    // 3. Tools: mutate timeline via MCP & persist to disk
    const upsertResult = await client.callTool({
      name: "larkspur_upsert_clip",
      arguments: {
        trackId: "track_environment",
        kind: "environment",
        startTime: 2,
        endTime: 6,
        content: "Passing train throws rhythmic amber strobes across the wet glass",
      },
    });
    expect(upsertResult.isError).toBeFalsy();
    const savedOnDisk = JSON.parse(fs.readFileSync(projectFile, "utf8")) as {
      tracks: Array<{ id: string; clips: unknown[] }>;
    };
    expect(savedOnDisk.tracks.find((t) => t.id === "track_environment")?.clips).toHaveLength(1);

    // 4. Tools: export standardized job bundle to disk
    const exportRes = await client.callTool({
      name: "larkspur_export_bundle",
      arguments: { targetId: "minimax-h3", outputPath: bundleFile },
    });
    expect(exportRes.isError).toBeFalsy();
    expect(fs.existsSync(bundleFile)).toBe(true);
    const bundleOnDisk = JSON.parse(fs.readFileSync(bundleFile, "utf8")) as { format: string; targetId: string };
    expect(bundleOnDisk.format).toBe("larkspur-compiled-job");
    expect(bundleOnDisk.targetId).toBe("minimax-h3");

    // 5. Multi-format import/export tools + formats resource
    const formatsRes = await client.readResource({ uri: "larkspur://formats" });
    const formatsText = "text" in formatsRes.contents[0] ? formatsRes.contents[0].text : "{}";
    expect(formatsText).toContain("larkspur-archive");
    expect(formatsText).toContain("otio");

    const edlOut = await client.callTool({
      name: "larkspur_export_format",
      arguments: { format: "edl", targetId: "minimax-h3" },
    });
    expect(edlOut.isError).toBeFalsy();
    const edlPayload = JSON.parse((edlOut.content as Array<{ type: string; text: string }>)[0].text) as {
      format: string;
      content: string;
    };
    expect(edlPayload.format).toBe("edl");
    expect(edlPayload.content).toContain("FCM: NON-DROP FRAME");

    const srtImport = await client.callTool({
      name: "larkspur_import_format",
      arguments: {
        filename: "extra.srt",
        mergeSubtitles: true,
        content: "1\n00:00:00,200 --> 00:00:02,000\nKai: Keep moving.\n",
      },
    });
    expect(srtImport.isError).toBeFalsy();

    // 6. Prompts: assemble_video_prompts
    const prompts = await client.listPrompts();
    expect(prompts.prompts.map((p) => p.name)).toContain("assemble_video_prompts");
    const promptResult = await client.getPrompt({
      name: "assemble_video_prompts",
      arguments: { targetId: "minimax-h3" },
    });
    expect(promptResult.messages[0].content).toMatchObject({ type: "text" });

    await client.close();
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
