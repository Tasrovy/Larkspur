import type { AspectRatio, TargetCapabilities, TargetSettingField } from "@larkspur/ir";

export const H3_TARGET_ID = "minimax-h3" as const;
export const H3_FPS = 24;
export const H3_LATENT_CONTEXT_WINDOWS = [5, 22, 39, 56] as const;

export const H3_ASPECT_RATIOS: Record<AspectRatio, [number, number]> = {
  "16:9": [16, 9],
  "9:16": [9, 16],
  "1:1": [1, 1],
  "4:3": [4, 3],
  "3:4": [3, 4],
  "3:2": [3, 2],
  "2:3": [2, 3],
  "21:9": [21, 9],
};

export const H3_REVIEW_SECTIONS = [
  "subject_definitions",
  "summary",
  "retention_analysis",
  "detailed_description",
  "overall_soundscape",
  "non_diegetic_music",
] as const;

export interface MiniMaxH3Settings {
  promptFormat: "Ref" | "FL";
  megapixels: number;
  continuitySeconds: number;
  seed: number;
  scheduler: string;
  steps: number;
  denoise: number;
  refImageSize: "match" | "max";
  emptySections: "自动补全" | "输出 N/A";
  firstFrameAssetId: string;
  lastFrameAssetId: string;
  additionalInstructions: string;
}

export const H3_DEFAULT_SETTINGS: MiniMaxH3Settings = {
  promptFormat: "Ref",
  megapixels: 0.98,
  continuitySeconds: 0.8,
  seed: 0,
  scheduler: "simple",
  steps: 30,
  denoise: 1.0,
  refImageSize: "match",
  emptySections: "自动补全",
  firstFrameAssetId: "",
  lastFrameAssetId: "",
  additionalInstructions: "",
};

export const H3_CAPABILITIES: TargetCapabilities = {
  fpsOptions: [24],
  defaultFps: 24,
  frameAlignmentDescription: "24 FPS with 17k+5 frame length rule and latent context windows (5/22/39/56)",
  resolutionStep: 32,
  maxSegmentSeconds: 10,
  supportsMultiSegment: true,
  supportsContextLock: true,
  supportsCharacterRefImages: true,
  supportsStyleRefImage: true,
  supportsEnvironmentRefImage: true,
  supportsFirstLastFrame: true,
  maxRefVideosPerSegment: 3,
  maxRefAudiosPerSegment: 3,
  supportedModes: ["Ref2VA", "FL2VA", "I2VA", "L2VA", "T2VA"],
  requiredPromptSections: [...H3_REVIEW_SECTIONS],
};

export const H3_SETTINGS_SCHEMA: TargetSettingField[] = [
  {
    key: "promptFormat",
    label: "Prompt Mode",
    type: "select",
    options: [
      { value: "Ref", label: "Ref (Ref2VA 6-Section)" },
      { value: "FL", label: "FL (T2VA / I2VA / FL2VA / L2VA)" },
    ],
    description: "Ref mode emits full six-section Ref2VA prompts; FL mode uses first/last frame anchors.",
  },
  {
    key: "megapixels",
    label: "Megapixels",
    type: "number",
    min: 0.1,
    max: 16,
    step: 0.02,
    description: "Target pixel budget rounded to nearest multiple of 32.",
  },
  {
    key: "continuitySeconds",
    label: "Continuity Lock (s)",
    type: "number",
    min: 0,
    max: 3,
    step: 0.1,
    description: "Prefix overlap locked from previous segment tail (snaps to 5/22/39/56 frames).",
  },
  {
    key: "refImageSize",
    label: "Reference Image Size",
    type: "select",
    options: [
      { value: "match", label: "match" },
      { value: "max", label: "max" },
    ],
  },
  {
    key: "emptySections",
    label: "Empty Sections Policy",
    type: "select",
    options: [
      { value: "自动补全", label: "自动补全" },
      { value: "输出 N/A", label: "输出 N/A" },
    ],
  },
  {
    key: "seed",
    label: "Seed",
    type: "number",
    min: 0,
    max: 2147483647,
    step: 1,
  },
  {
    key: "steps",
    label: "Sampler Steps",
    type: "number",
    min: 1,
    max: 120,
    step: 1,
  },
  {
    key: "scheduler",
    label: "Scheduler",
    type: "select",
    options: [
      { value: "simple", label: "simple" },
      { value: "normal", label: "normal" },
      { value: "karras", label: "karras" },
      { value: "beta", label: "beta" },
      { value: "sgm_uniform", label: "sgm_uniform" },
    ],
  },
  {
    key: "denoise",
    label: "Denoise",
    type: "number",
    min: 0.05,
    max: 1.0,
    step: 0.05,
  },
  {
    key: "firstFrameAssetId",
    label: "FL First Frame Asset",
    type: "asset",
    assetKind: "image",
    description: "Used only in FL mode for I2VA / FL2VA.",
  },
  {
    key: "lastFrameAssetId",
    label: "FL Last Frame Asset",
    type: "asset",
    assetKind: "image",
    description: "Used only in FL mode for L2VA / FL2VA.",
  },
  {
    key: "additionalInstructions",
    label: "Additional Instructions",
    type: "text",
    placeholder: "Optional global director note appended to prompt",
  },
];

export function resolveH3Settings(raw?: Record<string, unknown>): MiniMaxH3Settings {
  const s = raw ?? {};
  const emptyRaw = s.emptySections;
  const emptySections: "自动补全" | "输出 N/A" =
    emptyRaw === "输出 N/A" || emptyRaw === 2 || emptyRaw === "2" ? "输出 N/A" : "自动补全";
  return {
    promptFormat: s.promptFormat === "FL" ? "FL" : "Ref",
    megapixels: Number.isFinite(Number(s.megapixels)) && Number(s.megapixels) > 0 ? Number(s.megapixels) : 0.98,
    continuitySeconds:
      Number.isFinite(Number(s.continuitySeconds)) && Number(s.continuitySeconds) >= 0
        ? Number(s.continuitySeconds)
        : 0.8,
    seed: Number.isFinite(Number(s.seed)) ? Math.max(0, Math.floor(Number(s.seed))) : 0,
    scheduler: typeof s.scheduler === "string" && s.scheduler.trim() ? s.scheduler.trim() : "simple",
    steps: Number.isFinite(Number(s.steps)) && Number(s.steps) >= 1 ? Math.floor(Number(s.steps)) : 30,
    denoise:
      Number.isFinite(Number(s.denoise)) && Number(s.denoise) > 0
        ? Math.min(1, Math.max(0.01, Number(s.denoise)))
        : 1.0,
    refImageSize: s.refImageSize === "max" ? "max" : "match",
    emptySections,
    firstFrameAssetId: typeof s.firstFrameAssetId === "string" ? s.firstFrameAssetId : "",
    lastFrameAssetId: typeof s.lastFrameAssetId === "string" ? s.lastFrameAssetId : "",
    additionalInstructions: typeof s.additionalInstructions === "string" ? s.additionalInstructions : "",
  };
}
