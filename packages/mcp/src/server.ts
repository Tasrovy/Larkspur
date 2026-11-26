import fs from "node:fs";
import path from "node:path";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  createCharacter,
  createClip,
  type AudioCategory,
  type ClipKind,
  type ContinuityMode,
} from "@larkspur/ir";
import {
  buildAIAssemblyRequest,
  buildAIProjectContext,
  BUILTIN_DEFAULT_SKILL,
  parseAIAssemblyResponse,
} from "@larkspur/ai";
import {
  EXPORT_FORMAT_CATALOG,
  exportToFormat,
  IMPORT_FORMAT_CATALOG,
  importFromBuffer,
  type ExportFormatId,
  type ImportFormatId,
} from "@larkspur/formats";
import { ProjectWorkspace, type ProjectWorkspaceOptions } from "./store.js";

export interface LarkspurMcpServerHandle {
  server: McpServer;
  workspace: ProjectWorkspace;
}

function jsonText(value: unknown): { content: [{ type: "text"; text: string }] } {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
  };
}

export function createLarkspurMcpServer(
  options: ProjectWorkspaceOptions = {},
): LarkspurMcpServerHandle {
  const workspace = new ProjectWorkspace(options);
  const server = new McpServer({
    name: "larkspur-mcp",
    version: "0.1.0",
  });

  // --- Resources ---
  server.registerResource(
    "current-project",
    "larkspur://project/current",
    {
      title: "Current Larkspur Project IR",
      description: "Complete model-agnostic Larkspur director project JSON currently loaded in workspace.",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "larkspur://project/current",
          mimeType: "application/json",
          text: JSON.stringify(workspace.project, null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    "registered-targets",
    "larkspur://targets",
    {
      title: "Registered Video Model Targets",
      description: "All registered video generation target plugins, capabilities, and settings schemas.",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "larkspur://targets",
          mimeType: "application/json",
          text: JSON.stringify(
            workspace.registry.list().map((t) => ({
              id: t.id,
              name: t.name,
              vendor: t.vendor,
              description: t.description,
              capabilities: t.capabilities,
              defaultSettings: t.defaultSettings,
              settingsSchema: t.settingsSchema,
            })),
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.registerResource(
    "available-skills",
    "larkspur://skills",
    {
      title: "Available Director Assembly Skills",
      description: "Skill guides available for AI-assisted prompt assembly.",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "larkspur://skills",
          mimeType: "application/json",
          text: JSON.stringify(
            workspace.listSkills().map((s) => ({ id: s.id, name: s.name, source: s.source })),
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.registerResource(
    "compiled-target",
    new ResourceTemplate("larkspur://compiled/{targetId}", {
      list: async () => ({
        resources: workspace.registry.list().map((target) => ({
          uri: `larkspur://compiled/${target.id}`,
          name: `Compiled output (${target.name})`,
          description: `Deterministic compilation output for target ${target.id}`,
          mimeType: "application/json",
        })),
      }),
    }),
    {
      title: "Compiled Output by Target",
      description: "Live compiled segments, frame plans, media references, and prompts for a specific target.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const targetId = String(variables.targetId ?? workspace.project.project.defaultTargetId);
      const target = workspace.registry.require(targetId);
      const compiled = target.compile(workspace.project);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(compiled, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    "supported-formats",
    "larkspur://formats",
    {
      title: "Supported Import & Export File Formats",
      description: "Catalog of all project, subtitle, screenplay, NLE, and deliverable formats supported by Larkspur.",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "larkspur://formats",
          mimeType: "application/json",
          text: JSON.stringify(
            { importFormats: IMPORT_FORMAT_CATALOG, exportFormats: EXPORT_FORMAT_CATALOG },
            null,
            2,
          ),
        },
      ],
    }),
  );

  // --- Tools ---
  server.registerTool(
    "larkspur_load_project",
    {
      title: "Load Project or External Timeline Format",
      description:
        "Load a .larkspur, .larkspur.json, .h3proj, .h3proj.json, .yaml, .srt, .vtt, .fountain, .edl, or .otio file into the active MCP workspace.",
      inputSchema: {
        path: z.string().min(1).describe("Absolute or relative path to the file"),
        mergeSubtitles: z.boolean().optional().describe("When loading SRT/VTT, merge speech clips into current project"),
      },
    },
    async ({ path: projectFilePath, mergeSubtitles }) => {
      const loaded = await workspace.loadFromFile(projectFilePath, { mergeSubtitles });
      return jsonText({
        loadedPath: workspace.projectPath,
        format: loaded.format,
        note: loaded.note,
        project: loaded.project.project,
        characterCount: loaded.project.characters.length,
        trackCount: loaded.project.tracks.length,
        assetCount: loaded.project.assets.length,
      });
    },
  );

  server.registerTool(
    "larkspur_import_format",
    {
      title: "Import Inline Text Format (YAML / SRT / VTT / Fountain / EDL / OTIO)",
      description: "Import raw text content in YAML, SRT, VTT, Fountain, EDL, OTIO, or JSON format into the workspace.",
      inputSchema: {
        filename: z.string().min(1).describe("Filename with extension, e.g. dialogue.srt or script.fountain"),
        content: z.string().min(1).describe("Raw text content of the file"),
        format: z
          .enum(["larkspur-json", "h3proj-json", "yaml", "srt", "vtt", "fountain", "edl", "otio"])
          .optional(),
        mergeSubtitles: z.boolean().optional(),
      },
    },
    async ({ filename, content, format, mergeSubtitles }) => {
      const res = await importFromBuffer({
        filename,
        data: content,
        format: format as ImportFormatId | undefined,
        currentProject: workspace.project,
        mergeSubtitles,
      });
      workspace.project = res.project;
      workspace.saveIfBound();
      return jsonText({
        format: res.format,
        mode: res.mode,
        note: res.note,
        project: res.project.project,
        characterCount: res.project.characters.length,
        trackCount: res.project.tracks.length,
      });
    },
  );

  server.registerTool(
    "larkspur_export_format",
    {
      title: "Export Project or Prompts to Any Supported Format",
      description:
        "Export the active project to larkspur-json, larkspur-archive, yaml, larkjob-json, prompts-txt, storyboard-md, shotlist-csv, srt, vtt, fountain, edl, or otio.",
      inputSchema: {
        format: z.enum([
          "larkspur-json",
          "larkspur-archive",
          "yaml",
          "larkjob-json",
          "prompts-txt",
          "storyboard-md",
          "shotlist-csv",
          "srt",
          "vtt",
          "fountain",
          "edl",
          "otio",
        ]),
        targetId: z.string().optional().describe("Target ID for compiled outputs"),
        outputPath: z.string().optional().describe("Optional filesystem path to write the exported file"),
      },
    },
    async ({ format, targetId, outputPath }) => {
      const resolvedId = targetId || workspace.project.project.defaultTargetId;
      const target = workspace.registry.require(resolvedId);
      const compiled = target.compile(workspace.project);
      const bundle = target.exportBundle(workspace.project, compiled);
      const exported = await exportToFormat({
        format: format as ExportFormatId,
        project: workspace.project,
        compiled,
        bundle,
      });

      let writtenPath: string | null = null;
      if (outputPath) {
        writtenPath = path.resolve(outputPath);
        fs.mkdirSync(path.dirname(writtenPath), { recursive: true });
        if (typeof exported.data === "string") {
          fs.writeFileSync(writtenPath, exported.data, "utf8");
        } else {
          fs.writeFileSync(writtenPath, exported.data);
        }
      }

      return jsonText({
        format: exported.format,
        extension: exported.extension,
        binary: exported.binary,
        byteLength: typeof exported.data === "string" ? Buffer.byteLength(exported.data, "utf8") : exported.data.byteLength,
        writtenPath,
        content: typeof exported.data === "string" ? exported.data : undefined,
      });
    },
  );

  server.registerTool(
    "larkspur_get_project_summary",
    {
      title: "Get Project Summary",
      description: "Return a concise summary of the current Larkspur project, characters, tracks, and registered targets.",
    },
    async () => {
      const p = workspace.project;
      return jsonText({
        projectPath: workspace.projectPath,
        meta: p.project,
        characters: p.characters.map((c) => ({
          id: c.id,
          actorId: c.actorId,
          name: c.card.name,
          description: c.card.description,
          referenceAssetId: c.referenceAssetId,
        })),
        tracks: p.tracks.map((t) => ({
          id: t.id,
          name: t.name,
          type: t.type,
          ownerId: t.ownerId,
          clipCount: t.clips.length,
        })),
        assets: p.assets,
        registeredTargets: workspace.registry.list().map((t) => t.id),
      });
    },
  );

  server.registerTool(
    "larkspur_list_targets",
    {
      title: "List Video Model Targets",
      description: "List all registered video model targets and their physical capabilities.",
    },
    async () =>
      jsonText(
        workspace.registry.list().map((t) => ({
          id: t.id,
          name: t.name,
          vendor: t.vendor,
          description: t.description,
          capabilities: t.capabilities,
        })),
      ),
  );

  server.registerTool(
    "larkspur_compile_project",
    {
      title: "Compile Project for Target",
      description:
        "Compile the active Larkspur project for a specific video model target (e.g. minimax-h3, generic-cinematic).",
      inputSchema: {
        targetId: z.string().optional().describe("Target ID (defaults to project.defaultTargetId)"),
        settingsOverride: z.record(z.unknown()).optional().describe("Optional target settings override"),
      },
    },
    async ({ targetId, settingsOverride }) => {
      const resolvedId = targetId || workspace.project.project.defaultTargetId;
      const target = workspace.registry.require(resolvedId);
      const compiled = target.compile(workspace.project, settingsOverride);
      return jsonText(compiled);
    },
  );

  server.registerTool(
    "larkspur_get_ai_context",
    {
      title: "Get AI Semantic Assembly Context",
      description:
        "Return the complete structured AI semantic context and response contract for understanding the entire project and authoring validated prompts.",
      inputSchema: {
        targetId: z.string().optional().describe("Target ID (defaults to project.defaultTargetId)"),
        extraInstruction: z.string().optional().describe("Optional director guidance for assembly"),
      },
    },
    async ({ targetId, extraInstruction }) => {
      const resolvedId = targetId || workspace.project.project.defaultTargetId;
      const target = workspace.registry.require(resolvedId);
      const compiled = target.compile(workspace.project);
      const context = buildAIProjectContext(workspace.project, target, compiled);
      const requestText = buildAIAssemblyRequest(context, extraInstruction ?? "");
      return jsonText({ context, requestText });
    },
  );

  server.registerTool(
    "larkspur_upsert_character",
    {
      title: "Create or Update Character",
      description: "Add a new character (and its actor timeline track) or update an existing character card/instance.",
      inputSchema: {
        id: z.string().optional().describe("Existing character ID to update, or omit to create a new character"),
        name: z.string().min(1).describe("Character display name"),
        description: z.string().optional().describe("Fixed identity and physical appearance description"),
        defaultPosition: z.string().optional(),
        defaultPose: z.string().optional(),
        defaultEmotion: z.string().optional(),
        referenceAssetId: z.string().nullable().optional(),
      },
    },
    async (args) => {
      let resultCharId = args.id ?? "";
      const updated = workspace.updateProject((draft) => {
        const existing = args.id ? draft.characters.find((c) => c.id === args.id) : undefined;
        if (existing) {
          existing.card.name = args.name;
          if (args.description !== undefined) existing.card.description = args.description;
          if (args.defaultPosition !== undefined) existing.card.defaultPosition = args.defaultPosition;
          if (args.defaultPose !== undefined) existing.card.defaultPose = args.defaultPose;
          if (args.defaultEmotion !== undefined) existing.card.defaultEmotion = args.defaultEmotion;
          if (args.referenceAssetId !== undefined) existing.referenceAssetId = args.referenceAssetId;
          const track = draft.tracks.find((t) => t.type === "actor" && t.ownerId === existing.id);
          if (track) track.name = `${existing.card.name} (${existing.actorId})`;
          resultCharId = existing.id;
        } else {
          const usedNumbers = new Set(
            draft.characters.map((c) => Number(c.actorId.replace("actor_", ""))).filter(Number.isFinite),
          );
          let nextNum = 1;
          while (usedNumbers.has(nextNum)) nextNum += 1;
          const char = createCharacter(nextNum, {
            id: args.id || `char_${nextNum}_${Date.now().toString(36)}`,
            actorId: `actor_${nextNum}`,
            referenceAssetId: args.referenceAssetId ?? null,
            card: {
              name: args.name,
              description: args.description ?? "",
              preservation: "Preserve identity and fixed appearance throughout the video.",
              defaultPosition: args.defaultPosition ?? "",
              defaultPose: args.defaultPose ?? "",
              defaultEmotion: args.defaultEmotion ?? "",
              defaultAppearance: "",
              characterStyle: "",
              stylePriority: "global",
              referenceUsage: "Preserve identity and fixed appearance throughout the video.",
            },
          });
          draft.characters.push(char);
          draft.tracks.unshift({
            id: `track_${char.id}`,
            name: `${char.card.name} (${char.actorId})`,
            type: "actor",
            ownerId: char.id,
            clips: [],
          });
          resultCharId = char.id;
        }
      });
      return jsonText({
        character: updated.characters.find((c) => c.id === resultCharId),
        savedPath: workspace.projectPath,
      });
    },
  );

  server.registerTool(
    "larkspur_upsert_clip",
    {
      title: "Create or Update Timeline Clip",
      description: "Add or update a clip on a specific track in the active Larkspur project.",
      inputSchema: {
        trackId: z.string().min(1).describe("Target track ID"),
        clipId: z.string().optional().describe("Existing clip ID to update, or omit to create a new clip"),
        kind: z.enum(["body", "expression", "gaze", "speech", "environment", "camera", "lighting", "audio"]),
        startTime: z.number().min(0),
        endTime: z.number().positive(),
        content: z.string(),
        quality: z.string().optional(),
        result: z.string().optional(),
        targetActorId: z.string().nullable().optional(),
        audioType: z.enum(["ambient", "sfx", "music", "dialogue"]).optional(),
        continuityMode: z.enum(["full", "audio", "off"]).optional(),
        speechLanguage: z.string().optional(),
        speechDelivery: z.string().optional(),
        speechType: z.enum(["on-screen", "off-screen voiceover"]).optional(),
      },
    },
    async (args) => {
      let savedClipId = args.clipId ?? "";
      const updated = workspace.updateProject((draft) => {
        const track = draft.tracks.find((t) => t.id === args.trackId);
        if (!track) throw new Error(`Track not found: ${args.trackId}`);
        const existingIndex = args.clipId ? track.clips.findIndex((c) => c.id === args.clipId) : -1;
        const clip = createClip(args.kind as ClipKind, args.startTime, args.endTime, {
          id: existingIndex >= 0 ? track.clips[existingIndex].id : args.clipId,
          content: args.content,
          quality: args.quality ?? "",
          result: args.result ?? "",
          targetActorId: args.targetActorId ?? null,
          audioType: args.kind === "audio" ? ((args.audioType ?? "ambient") as AudioCategory) : undefined,
          continuityMode: (args.continuityMode ?? "full") as ContinuityMode,
          speech:
            args.kind === "speech"
              ? {
                  language: args.speechLanguage ?? "English",
                  variant: "",
                  accent: "",
                  pronunciation: "",
                  delivery: args.speechDelivery ?? "",
                  speechType: args.speechType ?? "on-screen",
                }
              : null,
        });
        if (existingIndex >= 0) {
          track.clips[existingIndex] = { ...track.clips[existingIndex], ...clip };
        } else {
          track.clips.push(clip);
        }
        savedClipId = clip.id;
      });
      const track = updated.tracks.find((t) => t.id === args.trackId);
      return jsonText({
        trackId: args.trackId,
        clip: track?.clips.find((c) => c.id === savedClipId),
        savedPath: workspace.projectPath,
      });
    },
  );

  server.registerTool(
    "larkspur_delete_clip",
    {
      title: "Delete Timeline Clip",
      description: "Delete a clip by ID from any track in the active project.",
      inputSchema: {
        clipId: z.string().min(1),
      },
    },
    async ({ clipId }) => {
      let removed = false;
      workspace.updateProject((draft) => {
        for (const track of draft.tracks) {
          const before = track.clips.length;
          track.clips = track.clips.filter((c) => c.id !== clipId);
          if (track.clips.length < before) removed = true;
        }
      });
      return jsonText({ clipId, removed, savedPath: workspace.projectPath });
    },
  );

  server.registerTool(
    "larkspur_apply_prompt_overrides",
    {
      title: "Validate and Apply AI Prompt Overrides",
      description:
        "Validate and apply either a marked LARKSPUR_SOURCE_HASH assembly document or explicit per-segment prompts to the active project.",
      inputSchema: {
        targetId: z.string().optional().describe("Target ID (defaults to project.defaultTargetId)"),
        assemblyDocument: z
          .string()
          .optional()
          .describe("Marked LARKSPUR_SOURCE_HASH + <<<LARKSPUR_SEGMENT_N_BEGIN>>> response text"),
        segmentPrompts: z
          .array(z.object({ segmentIndex: z.number().int().min(0), prompt: z.string() }))
          .optional()
          .describe("Explicit per-segment override list"),
      },
    },
    async ({ targetId, assemblyDocument, segmentPrompts }) => {
      const resolvedId = targetId || workspace.project.project.defaultTargetId;
      const target = workspace.registry.require(resolvedId);
      const compiled = target.compile(workspace.project);
      const nextOverrides: Record<number, string> = {};

      if (assemblyDocument) {
        const parsed = parseAIAssemblyResponse(assemblyDocument, compiled, target);
        Object.assign(nextOverrides, parsed.overrides);
      } else if (segmentPrompts && segmentPrompts.length > 0) {
        for (const item of segmentPrompts) {
          const seg = compiled.segments[item.segmentIndex];
          if (!seg) throw new Error(`Segment index ${item.segmentIndex} out of range`);
          if (target.validateOverride) {
            const check = target.validateOverride(seg, item.prompt);
            if (!check.valid) {
              throw new Error(`Segment ${item.segmentIndex + 1} failed validation: ${check.errors.join("; ")}`);
            }
          }
          nextOverrides[item.segmentIndex] = item.prompt.trim();
        }
      } else {
        throw new Error("Provide either assemblyDocument or segmentPrompts");
      }

      workspace.updateProject((draft) => {
        draft.promptOverrides[resolvedId] ||= {};
        const now = new Date().toISOString();
        for (const [idxStr, prompt] of Object.entries(nextOverrides)) {
          draft.promptOverrides[resolvedId][Number(idxStr)] = {
            prompt,
            sourceHash: compiled.sourceHash,
            updatedAt: now,
            source: "mcp",
          };
        }
      });

      return jsonText({
        targetId: resolvedId,
        sourceHash: compiled.sourceHash,
        appliedSegmentIndices: Object.keys(nextOverrides).map(Number),
        savedPath: workspace.projectPath,
      });
    },
  );

  server.registerTool(
    "larkspur_export_bundle",
    {
      title: "Export Compiled Job Bundle",
      description:
        "Compile and export a standardized .larkjob.json bundle ready for ComfyUI or external video generation runners.",
      inputSchema: {
        targetId: z.string().optional().describe("Target ID (defaults to project.defaultTargetId)"),
        outputPath: z.string().optional().describe("Optional filesystem path to write the exported bundle JSON"),
      },
    },
    async ({ targetId, outputPath }) => {
      const resolvedId = targetId || workspace.project.project.defaultTargetId;
      const target = workspace.registry.require(resolvedId);
      const compiled = target.compile(workspace.project);
      const bundle = target.exportBundle(workspace.project, compiled);
      let writtenPath: string | null = null;
      if (outputPath) {
        writtenPath = path.resolve(outputPath);
        fs.mkdirSync(path.dirname(writtenPath), { recursive: true });
        fs.writeFileSync(writtenPath, JSON.stringify(bundle, null, 2), "utf8");
      }
      return jsonText({ writtenPath, bundle });
    },
  );

  // --- Prompts ---
  server.registerPrompt(
    "assemble_video_prompts",
    {
      title: "Assemble Model-Ready Video Prompts",
      description:
        "Provide the full Larkspur director project IR, target model constraints, native compiled draft, and Skill guide so an AI can assemble final video prompts.",
      argsSchema: {
        targetId: z.string().optional().describe("Target model ID, e.g. minimax-h3 or generic-cinematic"),
        skillId: z.string().optional().describe("Optional Skill ID from larkspur://skills"),
        extraInstruction: z.string().optional().describe("Optional extra creative direction"),
      },
    },
    async ({ targetId, skillId, extraInstruction }) => {
      const resolvedId = targetId || workspace.project.project.defaultTargetId;
      const target = workspace.registry.require(resolvedId);
      const compiled = target.compile(workspace.project);
      const context = buildAIProjectContext(workspace.project, target, compiled);
      const requestText = buildAIAssemblyRequest(context, extraInstruction ?? "");
      const skills = workspace.listSkills();
      const skill = (skillId ? skills.find((s) => s.id === skillId) : skills[1] ?? skills[0]) ?? BUILTIN_DEFAULT_SKILL;

      return {
        description: `Larkspur AI prompt assembly for ${workspace.project.project.name} targeting ${target.name}`,
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `${skill.content}\n\n---\n\n${requestText}`,
            },
          },
        ],
      };
    },
  );

  return { server, workspace };
}
