export const LARKSPUR_PROJECT_FORMAT = "larkspur-director-project" as const;
export const LARKSPUR_PROJECT_VERSION = 1 as const;
export const LARKSPUR_BUNDLE_FORMAT = "larkspur-compiled-job" as const;
export const LARKSPUR_BUNDLE_VERSION = 1 as const;

export type PromptLanguage = "en" | "zh";
export type AspectRatio = "16:9" | "9:16" | "1:1" | "4:3" | "3:4" | "3:2" | "2:3" | "21:9";
export type MediaKind = "image" | "video" | "audio";
export type StylePriority = "global" | "character";
export type TrackType = "actor" | "environment" | "camera" | "lighting" | "audio";
export type ActorClipKind = "body" | "expression" | "gaze" | "speech";
export type ClipKind = ActorClipKind | "environment" | "camera" | "lighting" | "audio";
export type SpeechMode = "on-screen" | "off-screen voiceover";
export type AudioCategory = "ambient" | "sfx" | "music" | "dialogue";
export type ContinuityMode = "full" | "audio" | "off";
export type ReferenceRole = "motion" | "camera" | "lighting" | "environment" | "audio";

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  path: string;
  durationSeconds?: number;
  notes?: string;
}

export interface CharacterCard {
  name: string;
  description: string;
  preservation: string;
  defaultPosition: string;
  defaultPose: string;
  defaultEmotion: string;
  defaultAppearance: string;
  characterStyle: string;
  stylePriority: StylePriority;
  referenceUsage: string;
}

export interface CharacterInstance {
  positionOverride: string;
  poseOverride: string;
  emotionOverride: string;
  appearanceOverride: string;
}

export interface CharacterEntry {
  id: string;
  actorId: string;
  card: CharacterCard;
  instance: CharacterInstance;
  referenceAssetId: string | null;
}

export interface StyleSpec {
  style: string;
  rendering: string;
  colorPalette: string;
  texture: string;
  referenceAssetId: string | null;
  referenceUsage: string;
}

export interface EnvironmentCard {
  name: string;
  location: string;
  defaultTimeWeather: string;
  defaultBackground: string;
  defaultAtmosphere: string;
  preservation: string;
  referenceUsage: string;
}

export interface EnvironmentInstance {
  locationOverride: string;
  timeWeatherOverride: string;
  backgroundOverride: string;
  atmosphereOverride: string;
}

export interface EnvironmentSpec {
  card: EnvironmentCard;
  instance: EnvironmentInstance;
  referenceAssetId: string | null;
}

export interface SpeechSpec {
  language: string;
  variant: string;
  accent: string;
  pronunciation: string;
  delivery: string;
  speechType: SpeechMode;
}

export interface MediaBinding {
  assetId: string;
  role: ReferenceRole;
  trimStart?: number;
  trimEnd?: number;
  resizeToTarget?: boolean;
  personId?: string;
  personDescription?: string;
}

export interface CachedResultBinding {
  assetId: string;
  version: number;
}

export interface TimelineClip {
  id: string;
  kind: ClipKind;
  startTime: number;
  endTime: number;
  content: string;
  quality: string;
  result: string;
  targetActorId?: string | null;
  speech?: SpeechSpec | null;
  audioType?: AudioCategory;
  continuityMode?: ContinuityMode;
  reference?: MediaBinding | null;
  cachedResult?: CachedResultBinding | null;
}

export interface TimelineTrack {
  id: string;
  name: string;
  type: TrackType;
  ownerId: string | null;
  clips: TimelineClip[];
}

export interface PromptOverrideEntry {
  prompt: string;
  sourceHash?: string;
  updatedAt?: string;
  source?: "manual" | "ai" | "mcp";
}

export interface ProjectMeta {
  id: string;
  name: string;
  description: string;
  durationSeconds: number;
  aspectRatio: AspectRatio;
  promptLanguage: PromptLanguage;
  defaultTargetId: string;
}

export interface ProjectIR {
  format: typeof LARKSPUR_PROJECT_FORMAT;
  version: typeof LARKSPUR_PROJECT_VERSION;
  project: ProjectMeta;
  assets: MediaAsset[];
  characters: CharacterEntry[];
  style: StyleSpec;
  environment: EnvironmentSpec;
  tracks: TimelineTrack[];
  targetSettings: Record<string, Record<string, unknown>>;
  promptOverrides: Record<string, Record<number, PromptOverrideEntry>>;
  extensions?: Record<string, unknown>;
}

export interface TargetCapabilities {
  fpsOptions: number[];
  defaultFps: number;
  frameAlignmentDescription: string;
  resolutionStep: number;
  maxSegmentSeconds: number;
  supportsMultiSegment: boolean;
  supportsContextLock: boolean;
  supportsCharacterRefImages: boolean;
  supportsStyleRefImage: boolean;
  supportsEnvironmentRefImage: boolean;
  supportsFirstLastFrame: boolean;
  maxRefVideosPerSegment: number;
  maxRefAudiosPerSegment: number;
  supportedModes: string[];
  requiredPromptSections?: string[];
}

export type TargetSettingField =
  | {
      key: string;
      label: string;
      type: "number";
      min?: number;
      max?: number;
      step?: number;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: "select";
      options: { value: string; label: string }[];
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: "boolean";
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: "text";
      placeholder?: string;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: "asset";
      assetKind: MediaKind;
      description?: string;
    };

export interface CompiledMediaReference {
  slotType: "image" | "video" | "audio" | "first_frame" | "last_frame";
  slotIndex: number;
  label: string;
  assetId: string;
  assetPath: string;
  role: string;
  usage: string;
  trimStart?: number;
  trimEnd?: number;
  resizeToTarget?: boolean;
  personId?: string;
  personDescription?: string;
}

export interface SegmentPlan {
  segmentIndex: number;
  startSeconds: number;
  endSeconds: number;
  startFrame: number;
  endFrame: number;
  requestedFrames: number;
  lockedFrames: number;
  generationFrames: number;
  trailingFrames: number;
  visibleDurationSeconds: number;
  generationDurationSeconds: number;
  contextMode: ContinuityMode;
}

export interface CompiledSegment {
  plan: SegmentPlan;
  mode: string;
  width: number;
  height: number;
  fps: number;
  nativePrompt: string;
  effectivePrompt: string;
  hasOverride: boolean;
  overrideSource?: "manual" | "ai" | "mcp";
  references: CompiledMediaReference[];
  cachedResult?: { assetId: string; assetPath: string; version: number } | null;
  warnings: string[];
  metadata?: Record<string, unknown>;
}

export interface CompiledProjectResult {
  targetId: string;
  targetName: string;
  sourceHash: string;
  fps: number;
  width: number;
  height: number;
  mode: string;
  totalDurationSeconds: number;
  totalVisibleFrames: number;
  segments: CompiledSegment[];
  combinedPreviewText: string;
  warnings: string[];
  targetMetadata?: Record<string, unknown>;
}

export interface CompiledJobBundle {
  format: typeof LARKSPUR_BUNDLE_FORMAT;
  version: typeof LARKSPUR_BUNDLE_VERSION;
  exportedAt: string;
  projectId: string;
  projectName: string;
  targetId: string;
  targetName: string;
  sourceHash: string;
  settings: Record<string, unknown>;
  video: {
    mode: string;
    fps: number;
    width: number;
    height: number;
    aspectRatio: AspectRatio;
    totalDurationSeconds: number;
    totalVisibleFrames: number;
  };
  assets: MediaAsset[];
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
    contextMode: ContinuityMode;
    prompt: string;
    nativePrompt: string;
    hasOverride: boolean;
    references: CompiledMediaReference[];
    cachedResult?: { assetId: string; assetPath: string; version: number } | null;
  }>;
  runnerHints: {
    comfyui?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

export interface ValidationIssue {
  path: string;
  message: string;
  severity: "error" | "warning";
}

export interface PromptValidationResult {
  valid: boolean;
  errors: string[];
}

export interface ModelTargetPlugin {
  readonly id: string;
  readonly name: string;
  readonly vendor: string;
  readonly description: string;
  readonly capabilities: TargetCapabilities;
  readonly defaultSettings: Record<string, unknown>;
  readonly settingsSchema: TargetSettingField[];
  compile(project: ProjectIR, settings?: Record<string, unknown>): CompiledProjectResult;
  validateOverride?(segment: CompiledSegment, candidatePrompt: string): PromptValidationResult;
  exportBundle(
    project: ProjectIR,
    compiled: CompiledProjectResult,
    settings?: Record<string, unknown>,
  ): CompiledJobBundle;
}
