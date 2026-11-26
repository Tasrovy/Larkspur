import type { CompiledProjectResult, ModelTargetPlugin, ProjectIR } from "@larkspur/ir";

export type AIProviderStyle = "openai-compatible" | "anthropic" | "gemini";

export interface AIProviderConfig {
  style: AIProviderStyle;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  stream?: boolean;
}

export interface SkillDocument {
  id: string;
  name: string;
  source: string;
  content: string;
}

export interface AIProjectContext {
  schema: "larkspur-ai-context-v1";
  sourceHash: string;
  target: {
    id: string;
    name: string;
    vendor: string;
    mode: string;
    width: number;
    height: number;
    fps: number;
    capabilities: ModelTargetPlugin["capabilities"];
  };
  semanticContract: Record<string, string>;
  project: {
    meta: ProjectIR["project"];
    characters: ProjectIR["characters"];
    style: ProjectIR["style"];
    environment: ProjectIR["environment"];
    assets: ProjectIR["assets"];
    tracks: ProjectIR["tracks"];
  };
  segments: Array<{
    segmentIndex: number;
    startSeconds: number;
    endSeconds: number;
    startFrame: number;
    endFrame: number;
    visibleFrames: number;
    lockedFrames: number;
    generationFrames: number;
    trailingFrames: number;
    contextMode: string;
    references: CompiledProjectResult["segments"][number]["references"];
    nativePrompt: string;
    metadata?: Record<string, unknown>;
  }>;
  responseContract: {
    hashHeader: string;
    segmentBeginMarker: string;
    segmentEndMarker: string;
    fallbackToken: string;
    requiredSections?: string[];
  };
}

export interface ParsedAIAssembly {
  sourceHash: string;
  overrides: Record<number, string>;
  appliedSegments: number[];
  fallbackSegments: number[];
  warnings: string[];
}

export interface AIAssemblyResult extends ParsedAIAssembly {
  rawText: string;
  requestText: string;
  context: AIProjectContext;
}

export const BUILTIN_DEFAULT_SKILL: SkillDocument = {
  id: "builtin:default-director-assembly",
  name: "Larkspur Default Director Assembly",
  source: "builtin",
  content: [
    "# Larkspur Director Prompt Assembly Skill",
    "",
    "You are a precision video-director prompt compiler working inside Larkspur.",
    "1. Preserve every character identity, clip time range, continuity lock window, and director intent without inventing extra characters or contradictory actions.",
    "2. Respect semantic boundaries: character cards describe fixed appearance only; instances describe initial fallback state; timeline clips own time-local actions; reference videos/audios own their declared semantic role.",
    "3. Keep every target-required media tag (<Subject N>, <Picture N>, <Video N>, <Audio N>) and every required section header verbatim in exact order.",
    "4. Resolve all {actor_N} macros into display names; never emit raw {actor_1} placeholders.",
    "5. Return ONLY the marked assembly document with LARKSPUR_SOURCE_HASH and <<<LARKSPUR_SEGMENT_N_BEGIN>>> ... <<<LARKSPUR_SEGMENT_N_END>>> blocks.",
  ].join("\n"),
};
