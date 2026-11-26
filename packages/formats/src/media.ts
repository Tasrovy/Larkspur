import type { MediaKind } from "@larkspur/ir";

export const IMAGE_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "bmp",
  "tif",
  "tiff",
  "gif",
  "avif",
] as const;

export const VIDEO_EXTENSIONS = [
  "mp4",
  "mov",
  "webm",
  "mkv",
  "avi",
  "m4v",
] as const;

export const AUDIO_EXTENSIONS = [
  "wav",
  "mp3",
  "flac",
  "ogg",
  "m4a",
  "aac",
  "aiff",
  "opus",
] as const;

export type ImportFormatId =
  | "larkspur-json"
  | "larkspur-archive"
  | "h3proj-json"
  | "h3proj-archive"
  | "yaml"
  | "srt"
  | "vtt"
  | "fountain"
  | "edl"
  | "otio";

export type ExportFormatId =
  | "larkspur-json"
  | "larkspur-archive"
  | "yaml"
  | "larkjob-json"
  | "prompts-txt"
  | "storyboard-md"
  | "shotlist-csv"
  | "srt"
  | "vtt"
  | "fountain"
  | "edl"
  | "otio";

export interface FormatDescriptor {
  id: ImportFormatId | ExportFormatId;
  label: string;
  extensions: string[];
  binary: boolean;
  category: "project" | "exchange" | "deliverable";
  description: string;
}

export const IMPORT_FORMAT_CATALOG: FormatDescriptor[] = [
  {
    id: "larkspur-json",
    label: "Larkspur Project JSON",
    extensions: ["larkspur.json", "json"],
    binary: false,
    category: "project",
    description: "Native Larkspur model-agnostic project IR.",
  },
  {
    id: "larkspur-archive",
    label: "Larkspur Archive (.larkspur)",
    extensions: ["larkspur"],
    binary: true,
    category: "project",
    description: "Portable self-contained ZIP package with project JSON and embedded media.",
  },
  {
    id: "h3proj-archive",
    label: "Legacy MiniMax H3 Archive (.h3proj)",
    extensions: ["h3proj"],
    binary: true,
    category: "project",
    description: "Legacy ComfyUI MiniMax H3 zipped director project bundle.",
  },
  {
    id: "h3proj-json",
    label: "Legacy MiniMax H3 JSON (.h3proj.json)",
    extensions: ["h3proj.json"],
    binary: false,
    category: "project",
    description: "Legacy ComfyUI MiniMax H3 director project v1 JSON.",
  },
  {
    id: "yaml",
    label: "YAML Project (.yaml / .yml)",
    extensions: ["yaml", "yml"],
    binary: false,
    category: "project",
    description: "Human-readable YAML project representation.",
  },
  {
    id: "srt",
    label: "SubRip Subtitles (.srt)",
    extensions: ["srt"],
    binary: false,
    category: "exchange",
    description: "Import timed dialogue lines into actor speech tracks.",
  },
  {
    id: "vtt",
    label: "WebVTT Subtitles (.vtt)",
    extensions: ["vtt"],
    binary: false,
    category: "exchange",
    description: "Import WebVTT captions into actor speech tracks.",
  },
  {
    id: "fountain",
    label: "Fountain Screenplay (.fountain)",
    extensions: ["fountain"],
    binary: false,
    category: "exchange",
    description: "Import scene headings, actions, and dialogue from Fountain screenplays.",
  },
  {
    id: "edl",
    label: "CMX 3600 EDL (.edl)",
    extensions: ["edl"],
    binary: false,
    category: "exchange",
    description: "Import edit cut timings and notes from Premiere Pro / DaVinci Resolve EDL.",
  },
  {
    id: "otio",
    label: "OpenTimelineIO (.otio)",
    extensions: ["otio"],
    binary: false,
    category: "exchange",
    description: "Import tracks and timed clips from OpenTimelineIO JSON.",
  },
];

export const EXPORT_FORMAT_CATALOG: FormatDescriptor[] = [
  {
    id: "larkspur-archive",
    label: "Larkspur Archive (.larkspur)",
    extensions: ["larkspur"],
    binary: true,
    category: "project",
    description: "Portable ZIP bundle with project JSON + embedded media files.",
  },
  {
    id: "larkspur-json",
    label: "Larkspur Project JSON (.larkspur.json)",
    extensions: ["larkspur.json"],
    binary: false,
    category: "project",
    description: "Native Larkspur project JSON.",
  },
  {
    id: "yaml",
    label: "YAML Project (.yaml)",
    extensions: ["yaml"],
    binary: false,
    category: "project",
    description: "Git-friendly human-readable YAML project.",
  },
  {
    id: "larkjob-json",
    label: "Compiled Job Bundle (.larkjob.json)",
    extensions: ["larkjob.json"],
    binary: false,
    category: "deliverable",
    description: "Target-compiled manifest for ComfyUI bridge and external runners.",
  },
  {
    id: "prompts-txt",
    label: "Plain Prompts (.txt)",
    extensions: ["txt"],
    binary: false,
    category: "deliverable",
    description: "Combined compiled prompts ready for copy/paste.",
  },
  {
    id: "storyboard-md",
    label: "Director Storyboard & Prompts (.md)",
    extensions: ["md"],
    binary: false,
    category: "deliverable",
    description: "Formatted Markdown sheet with cast, segments, media refs, and prompts.",
  },
  {
    id: "shotlist-csv",
    label: "Shot & Track Schedule (.csv)",
    extensions: ["csv"],
    binary: false,
    category: "deliverable",
    description: "Spreadsheet CSV of every track clip and timing for Excel / Notion.",
  },
  {
    id: "srt",
    label: "SubRip Subtitles (.srt)",
    extensions: ["srt"],
    binary: false,
    category: "exchange",
    description: "Export timeline dialogue clips as standard .srt subtitles.",
  },
  {
    id: "vtt",
    label: "WebVTT Subtitles (.vtt)",
    extensions: ["vtt"],
    binary: false,
    category: "exchange",
    description: "Export timeline dialogue clips as .vtt captions.",
  },
  {
    id: "fountain",
    label: "Fountain Screenplay (.fountain)",
    extensions: ["fountain"],
    binary: false,
    category: "exchange",
    description: "Export timeline into standard Fountain screenplay format.",
  },
  {
    id: "edl",
    label: "CMX 3600 EDL (.edl)",
    extensions: ["edl"],
    binary: false,
    category: "exchange",
    description: "Export segments/clips as Premiere Pro & DaVinci Resolve compatible EDL.",
  },
  {
    id: "otio",
    label: "OpenTimelineIO (.otio)",
    extensions: ["otio"],
    binary: false,
    category: "exchange",
    description: "Export full multi-track timeline to OpenTimelineIO JSON.",
  },
];

const IMAGE_SET = new Set<string>(IMAGE_EXTENSIONS);
const VIDEO_SET = new Set<string>(VIDEO_EXTENSIONS);
const AUDIO_SET = new Set<string>(AUDIO_EXTENSIONS);

export function getExtension(filename: string): string {
  const lower = filename.trim().toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot >= 0 ? lower.slice(dot + 1) : "";
}

export function detectMediaKind(filename: string): MediaKind | null {
  const ext = getExtension(filename);
  if (IMAGE_SET.has(ext)) return "image";
  if (VIDEO_SET.has(ext)) return "video";
  if (AUDIO_SET.has(ext)) return "audio";
  return null;
}

export function detectImportFormat(filename: string): ImportFormatId | null {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".larkspur.json")) return "larkspur-json";
  if (lower.endsWith(".h3proj.json")) return "h3proj-json";
  if (lower.endsWith(".larkspur")) return "larkspur-archive";
  if (lower.endsWith(".h3proj")) return "h3proj-archive";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "yaml";
  if (lower.endsWith(".srt")) return "srt";
  if (lower.endsWith(".vtt")) return "vtt";
  if (lower.endsWith(".fountain")) return "fountain";
  if (lower.endsWith(".edl")) return "edl";
  if (lower.endsWith(".otio")) return "otio";
  if (lower.endsWith(".json")) return "larkspur-json";
  return null;
}
