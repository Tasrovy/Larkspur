import {
  loadProjectFromUnknownJson,
  type CompiledJobBundle,
  type CompiledProjectResult,
  type ProjectIR,
} from "@larkspur/ir";
import { packLarkspurArchive, unpackProjectArchive, type EmbeddedAssetInput } from "./archive.js";
import { exportPromptsTxt, exportShotlistCsv, exportStoryboardMarkdown } from "./deliverables.js";
import { exportProjectEdl, importEdlAsProject } from "./edl.js";
import { exportProjectOtio, importOtioAsProject } from "./otio.js";
import { exportProjectFountain, importFountainAsProject } from "./fountain.js";
import {
  detectImportFormat,
  type ExportFormatId,
  type ImportFormatId,
} from "./media.js";
import {
  exportProjectSrt,
  exportProjectVtt,
  importSubtitlesAsProject,
  importSubtitlesIntoProject,
} from "./subtitles.js";
import { exportProjectYaml, importProjectYaml } from "./yaml.js";

export interface UnifiedImportResult {
  format: ImportFormatId;
  project: ProjectIR;
  mode: "replace" | "merged-subtitles";
  embeddedFiles?: Map<string, Uint8Array>;
  note: string;
}

export async function importFromBuffer(options: {
  filename: string;
  data: Uint8Array | string;
  format?: ImportFormatId;
  currentProject?: ProjectIR;
  mergeSubtitles?: boolean;
  fps?: number;
}): Promise<UnifiedImportResult> {
  const format = options.format ?? detectImportFormat(options.filename);
  if (!format) {
    throw new Error(`Unsupported import file format: "${options.filename}"`);
  }

  const baseName = options.filename.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "") || "Imported Project";
  const bytes =
    typeof options.data === "string" ? new TextEncoder().encode(options.data) : options.data;
  const text = () =>
    typeof options.data === "string" ? options.data : new TextDecoder("utf-8").decode(options.data);

  if (format === "larkspur-archive" || format === "h3proj-archive") {
    const unpacked = await unpackProjectArchive(bytes);
    return {
      format: unpacked.sourceFormat,
      project: unpacked.project,
      mode: "replace",
      embeddedFiles: unpacked.embeddedFiles,
      note: `Unpacked ${unpacked.sourceFormat} (${unpacked.embeddedFiles.size} embedded asset(s)).`,
    };
  }

  if (format === "larkspur-json" || format === "h3proj-json") {
    const project = loadProjectFromUnknownJson(JSON.parse(text()));
    return {
      format,
      project,
      mode: "replace",
      note: `Loaded ${format} project "${project.project.name}".`,
    };
  }

  if (format === "yaml") {
    const project = importProjectYaml(text());
    return {
      format: "yaml",
      project,
      mode: "replace",
      note: `Imported YAML project "${project.project.name}".`,
    };
  }

  if (format === "srt" || format === "vtt") {
    if (options.mergeSubtitles && options.currentProject) {
      const merged = importSubtitlesIntoProject(options.currentProject, text());
      return {
        format,
        project: merged.project,
        mode: "merged-subtitles",
        note: `Merged ${merged.importedCount} ${format.toUpperCase()} subtitle cue(s) into actor speech tracks.`,
      };
    }
    const project = importSubtitlesAsProject(text(), baseName);
    return {
      format,
      project,
      mode: "replace",
      note: `Imported ${format.toUpperCase()} subtitles into new project "${project.project.name}".`,
    };
  }

  if (format === "fountain") {
    const project = importFountainAsProject(text(), baseName);
    return {
      format: "fountain",
      project,
      mode: "replace",
      note: `Imported Fountain screenplay "${project.project.name}".`,
    };
  }

  if (format === "edl") {
    const project = importEdlAsProject(text(), options.fps ?? 24, baseName);
    return {
      format: "edl",
      project,
      mode: "replace",
      note: `Imported CMX 3600 EDL timeline "${project.project.name}".`,
    };
  }

  if (format === "otio") {
    const project = importOtioAsProject(text());
    return {
      format: "otio",
      project,
      mode: "replace",
      note: `Imported OpenTimelineIO timeline "${project.project.name}".`,
    };
  }

  throw new Error(`Unhandled import format: ${format}`);
}

export interface UnifiedExportResult {
  format: ExportFormatId;
  extension: string;
  mimeType: string;
  binary: boolean;
  data: Uint8Array | string;
}

export async function exportToFormat(options: {
  format: ExportFormatId;
  project: ProjectIR;
  compiled?: CompiledProjectResult | null;
  bundle?: CompiledJobBundle | null;
  embeddedAssets?: EmbeddedAssetInput[];
}): Promise<UnifiedExportResult> {
  const { format, project, compiled, bundle, embeddedAssets } = options;

  switch (format) {
    case "larkspur-json":
      return {
        format,
        extension: "larkspur.json",
        mimeType: "application/json",
        binary: false,
        data: JSON.stringify(project, null, 2),
      };
    case "larkspur-archive":
      return {
        format,
        extension: "larkspur",
        mimeType: "application/zip",
        binary: true,
        data: await packLarkspurArchive(project, embeddedAssets ?? []),
      };
    case "yaml":
      return {
        format,
        extension: "yaml",
        mimeType: "application/yaml",
        binary: false,
        data: exportProjectYaml(project),
      };
    case "larkjob-json":
      if (!bundle) throw new Error("Compiled bundle is required for larkjob-json export");
      return {
        format,
        extension: `${bundle.targetId}.larkjob.json`,
        mimeType: "application/json",
        binary: false,
        data: JSON.stringify(bundle, null, 2),
      };
    case "prompts-txt":
      if (!compiled) throw new Error("Compiled output is required for prompts-txt export");
      return {
        format,
        extension: "txt",
        mimeType: "text/plain",
        binary: false,
        data: exportPromptsTxt(compiled),
      };
    case "storyboard-md":
      if (!compiled) throw new Error("Compiled output is required for storyboard-md export");
      return {
        format,
        extension: "md",
        mimeType: "text/markdown",
        binary: false,
        data: exportStoryboardMarkdown(project, compiled),
      };
    case "shotlist-csv":
      return {
        format,
        extension: "csv",
        mimeType: "text/csv",
        binary: false,
        data: exportShotlistCsv(project),
      };
    case "srt":
      return {
        format,
        extension: "srt",
        mimeType: "application/x-subrip",
        binary: false,
        data: exportProjectSrt(project),
      };
    case "vtt":
      return {
        format,
        extension: "vtt",
        mimeType: "text/vtt",
        binary: false,
        data: exportProjectVtt(project),
      };
    case "fountain":
      return {
        format,
        extension: "fountain",
        mimeType: "text/plain",
        binary: false,
        data: exportProjectFountain(project),
      };
    case "edl":
      return {
        format,
        extension: "edl",
        mimeType: "text/plain",
        binary: false,
        data: exportProjectEdl(project, compiled),
      };
    case "otio":
      return {
        format,
        extension: "otio",
        mimeType: "application/json",
        binary: false,
        data: exportProjectOtio(project, compiled?.fps ?? 24),
      };
  }
}

export * from "./media.js";
export * from "./zip.js";
export * from "./archive.js";
export * from "./yaml.js";
export * from "./subtitles.js";
export * from "./fountain.js";
export * from "./edl.js";
export * from "./otio.js";
export * from "./deliverables.js";
