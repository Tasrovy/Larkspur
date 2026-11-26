import { createCharacter, createClip, createId } from "./defaults.js";
import {
  LARKSPUR_PROJECT_FORMAT,
  LARKSPUR_PROJECT_VERSION,
  type AspectRatio,
  type AudioCategory,
  type CharacterEntry,
  type ClipKind,
  type MediaAsset,
  type ProjectIR,
  type PromptLanguage,
  type ReferenceRole,
  type TimelineClip,
  type TimelineTrack,
  type ValidationIssue,
} from "./types.js";

const ACTOR_MACRO_RE = /^actor_[1-9][0-9]*$/;
const ACTOR_TOKEN_RE = /\{(actor[^}]*)\}/g;
const PERSON_ID_RE = /^person_[1-9][0-9]*$/;

const VALID_ASPECT_RATIOS = new Set<AspectRatio>([
  "16:9",
  "9:16",
  "1:1",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "21:9",
]);

function checkActorTokens(
  text: string | undefined,
  declaredMacros: Set<string>,
  path: string,
  issues: ValidationIssue[],
): void {
  if (!text) return;
  for (const match of text.matchAll(ACTOR_TOKEN_RE)) {
    const token = match[1];
    if (!ACTOR_MACRO_RE.test(token)) {
      issues.push({
        path,
        severity: "error",
        message: `Invalid actor macro {${token}}; expected format {actor_1}, {actor_2}, ...`,
      });
    } else if (!declaredMacros.has(token)) {
      issues.push({
        path,
        severity: "error",
        message: `Undeclared actor macro {${token}}`,
      });
    }
  }
}

export function validateProjectIR(project: ProjectIR): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!project || project.format !== LARKSPUR_PROJECT_FORMAT) {
    issues.push({
      path: "format",
      severity: "error",
      message: `Expected project format "${LARKSPUR_PROJECT_FORMAT}"`,
    });
    return issues;
  }
  if (project.version !== LARKSPUR_PROJECT_VERSION) {
    issues.push({
      path: "version",
      severity: "error",
      message: `Unsupported project version: ${String(project.version)}`,
    });
  }

  const duration = Number(project.project?.durationSeconds);
  if (!Number.isFinite(duration) || duration < 0.21 || duration > 600) {
    issues.push({
      path: "project.durationSeconds",
      severity: "error",
      message: "Project duration must be between 0.21 and 600 seconds",
    });
  }

  if (!VALID_ASPECT_RATIOS.has(project.project?.aspectRatio)) {
    issues.push({
      path: "project.aspectRatio",
      severity: "error",
      message: `Unsupported aspect ratio: ${String(project.project?.aspectRatio)}`,
    });
  }

  const assetMap = new Map<string, MediaAsset>();
  for (const [index, asset] of (project.assets ?? []).entries()) {
    if (!asset.id || assetMap.has(asset.id)) {
      issues.push({
        path: `assets[${index}].id`,
        severity: "error",
        message: `Invalid or duplicate asset id: "${asset.id}"`,
      });
    } else {
      assetMap.set(asset.id, asset);
    }
    if (!asset.path?.trim()) {
      issues.push({
        path: `assets[${index}].path`,
        severity: "warning",
        message: `Asset "${asset.name || asset.id}" has an empty path`,
      });
    }
  }

  if (!Array.isArray(project.characters) || project.characters.length === 0) {
    issues.push({
      path: "characters",
      severity: "error",
      message: "At least one character entry is required",
    });
  }

  const charIds = new Set<string>();
  const actorMacros = new Set<string>();
  for (const [index, char] of (project.characters ?? []).entries()) {
    if (!char.id || charIds.has(char.id)) {
      issues.push({
        path: `characters[${index}].id`,
        severity: "error",
        message: `Invalid or duplicate character id: "${char.id}"`,
      });
    } else {
      charIds.add(char.id);
    }
    if (!ACTOR_MACRO_RE.test(char.actorId)) {
      issues.push({
        path: `characters[${index}].actorId`,
        severity: "error",
        message: `Invalid actor macro id "${char.actorId}"; expected actor_1, actor_2, ...`,
      });
    } else if (actorMacros.has(char.actorId)) {
      issues.push({
        path: `characters[${index}].actorId`,
        severity: "error",
        message: `Duplicate actor macro id "${char.actorId}"`,
      });
    } else {
      actorMacros.add(char.actorId);
    }
    if (char.referenceAssetId) {
      const asset = assetMap.get(char.referenceAssetId);
      if (!asset || asset.kind !== "image") {
        issues.push({
          path: `characters[${index}].referenceAssetId`,
          severity: "error",
          message: `Character "${char.card.name || char.actorId}" references missing or non-image asset "${char.referenceAssetId}"`,
        });
      }
    }
  }

  for (const [index, char] of (project.characters ?? []).entries()) {
    checkActorTokens(char.instance.positionOverride, actorMacros, `characters[${index}].instance.positionOverride`, issues);
    checkActorTokens(char.instance.poseOverride, actorMacros, `characters[${index}].instance.poseOverride`, issues);
    checkActorTokens(char.instance.emotionOverride, actorMacros, `characters[${index}].instance.emotionOverride`, issues);
    checkActorTokens(char.instance.appearanceOverride, actorMacros, `characters[${index}].instance.appearanceOverride`, issues);
  }

  if (project.style?.referenceAssetId) {
    const asset = assetMap.get(project.style.referenceAssetId);
    if (!asset || asset.kind !== "image") {
      issues.push({
        path: "style.referenceAssetId",
        severity: "error",
        message: `Style card references missing or non-image asset "${project.style.referenceAssetId}"`,
      });
    }
  }
  checkActorTokens(project.style?.style, actorMacros, "style.style", issues);
  checkActorTokens(project.style?.rendering, actorMacros, "style.rendering", issues);
  checkActorTokens(project.style?.colorPalette, actorMacros, "style.colorPalette", issues);
  checkActorTokens(project.style?.texture, actorMacros, "style.texture", issues);

  if (project.environment?.referenceAssetId) {
    const asset = assetMap.get(project.environment.referenceAssetId);
    if (!asset || asset.kind !== "image") {
      issues.push({
        path: "environment.referenceAssetId",
        severity: "error",
        message: `Environment card references missing or non-image asset "${project.environment.referenceAssetId}"`,
      });
    }
  }
  checkActorTokens(project.environment?.card.location, actorMacros, "environment.card.location", issues);
  checkActorTokens(project.environment?.instance.locationOverride, actorMacros, "environment.instance.locationOverride", issues);
  checkActorTokens(project.environment?.instance.backgroundOverride, actorMacros, "environment.instance.backgroundOverride", issues);
  checkActorTokens(project.environment?.instance.atmosphereOverride, actorMacros, "environment.instance.atmosphereOverride", issues);

  const overlapBuckets = new Map<string, TimelineClip[]>();

  for (const [trackIndex, track] of (project.tracks ?? []).entries()) {
    if (track.type === "actor" && (!track.ownerId || !charIds.has(track.ownerId))) {
      issues.push({
        path: `tracks[${trackIndex}].ownerId`,
        severity: "error",
        message: `Actor track "${track.name}" references undeclared character "${String(track.ownerId)}"`,
      });
    }

    for (const [clipIndex, clip] of (track.clips ?? []).entries()) {
      const clipPath = `tracks[${trackIndex}].clips[${clipIndex}]`;
      if (clip.startTime < 0 || clip.endTime <= clip.startTime) {
        issues.push({
          path: clipPath,
          severity: "error",
          message: `Clip "${clip.id}" must satisfy 0 <= startTime < endTime`,
        });
      }
      if (Number.isFinite(duration) && clip.endTime > duration + 1e-6) {
        issues.push({
          path: clipPath,
          severity: "error",
          message: `Clip "${clip.id}" (${clip.endTime}s) exceeds project duration (${duration}s)`,
        });
      }
      if (track.type === "actor" && !["body", "expression", "gaze", "speech"].includes(clip.kind)) {
        issues.push({
          path: `${clipPath}.kind`,
          severity: "error",
          message: `Actor track clip "${clip.id}" has invalid kind "${clip.kind}"`,
        });
      }
      if (track.type !== "actor" && clip.kind !== track.type) {
        issues.push({
          path: `${clipPath}.kind`,
          severity: "error",
          message: `${track.type} track clip "${clip.id}" has mismatched kind "${clip.kind}"`,
        });
      }
      if (clip.targetActorId && !charIds.has(clip.targetActorId)) {
        issues.push({
          path: `${clipPath}.targetActorId`,
          severity: "error",
          message: `Clip "${clip.id}" targets undeclared character "${clip.targetActorId}"`,
        });
      }
      checkActorTokens(clip.content, actorMacros, `${clipPath}.content`, issues);
      checkActorTokens(clip.quality, actorMacros, `${clipPath}.quality`, issues);
      checkActorTokens(clip.result, actorMacros, `${clipPath}.result`, issues);
      if (clip.speech) {
        checkActorTokens(clip.speech.delivery, actorMacros, `${clipPath}.speech.delivery`, issues);
      }
      if (clip.reference) {
        const asset = assetMap.get(clip.reference.assetId);
        if (!asset) {
          issues.push({
            path: `${clipPath}.reference.assetId`,
            severity: "error",
            message: `Clip "${clip.id}" references missing asset "${clip.reference.assetId}"`,
          });
        }
        if (clip.reference.personId || clip.reference.personDescription) {
          if (!PERSON_ID_RE.test(clip.reference.personId ?? "")) {
            issues.push({
              path: `${clipPath}.reference.personId`,
              severity: "error",
              message: `Clip "${clip.id}" has invalid personId "${String(clip.reference.personId)}"`,
            });
          }
          checkActorTokens(
            clip.reference.personDescription,
            actorMacros,
            `${clipPath}.reference.personDescription`,
            issues,
          );
        }
      }
      if (clip.cachedResult) {
        const asset = assetMap.get(clip.cachedResult.assetId);
        if (!asset || asset.kind !== "video") {
          issues.push({
            path: `${clipPath}.cachedResult.assetId`,
            severity: "error",
            message: `Clip "${clip.id}" cached result references missing or non-video asset "${clip.cachedResult.assetId}"`,
          });
        }
      }

      if (clip.kind !== "audio") {
        const bucketKey = `${track.type}:${track.ownerId ?? "global"}:${clip.kind}`;
        const list = overlapBuckets.get(bucketKey) ?? [];
        list.push(clip);
        overlapBuckets.set(bucketKey, list);
      }
    }
  }

  for (const [bucketKey, clips] of overlapBuckets.entries()) {
    const sorted = [...clips].sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].startTime < sorted[i - 1].endTime - 1e-6) {
        issues.push({
          path: "tracks",
          severity: "error",
          message: `Timeline conflict (${bucketKey}): clip "${sorted[i - 1].id}" overlaps clip "${sorted[i].id}"`,
        });
      }
    }
  }

  return issues;
}

export function assertValidProjectIR(project: ProjectIR): void {
  const errors = validateProjectIR(project).filter((issue) => issue.severity === "error");
  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.message).join("; "));
  }
}

interface LegacyProjectShape {
  format?: string;
  version?: number;
  project?: {
    id?: string;
    name?: string;
    duration_seconds?: number;
    prompt_language?: string;
  };
  assets?: Array<{ id: string; kind: "image" | "video" | "audio"; path: string }>;
  characters?: Array<{
    id: string;
    card?: Record<string, unknown>;
    instance?: Record<string, unknown>;
    reference_asset?: string | null;
  }>;
  style?: { card?: Record<string, unknown>; reference_asset?: string | null };
  environment?: {
    card?: Record<string, unknown>;
    instance?: Record<string, unknown>;
    reference_asset?: string | null;
  };
  tracks?: Array<{
    id: string;
    type: "actor" | "environment" | "system";
    owner?: string | null;
    clips?: Array<{
      id?: string;
      type: string;
      fields?: Record<string, unknown>;
      target?: string | null;
      language?: Record<string, unknown> | null;
      reference?: Record<string, unknown> | null;
      cached_result?: Record<string, unknown> | null;
    }>;
  }>;
  extensions?: Record<string, unknown>;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Imports a legacy ComfyUI `minimax-h3-director-project` v1 JSON object into a model-agnostic Larkspur ProjectIR.
 */
export function importLegacyH3Project(raw: unknown): ProjectIR {
  const legacy = raw as LegacyProjectShape;
  if (!legacy || legacy.format !== "minimax-h3-director-project") {
    throw new Error("Input is not a legacy minimax-h3-director-project v1 document");
  }

  const promptLanguage: PromptLanguage = legacy.project?.prompt_language === "中文" ? "zh" : "en";
  const assets: MediaAsset[] = (legacy.assets ?? []).map((item) => {
    const parts = item.path.replace(/\\/g, "/").split("/");
    return {
      id: item.id,
      name: parts[parts.length - 1] || item.id,
      kind: item.kind,
      path: item.path,
    };
  });

  const characters: CharacterEntry[] = (legacy.characters ?? []).map((entry, idx) => {
    const card = entry.card ?? {};
    const inst = entry.instance ?? {};
    const actorId = asString(inst.actor_id) || `actor_${idx + 1}`;
    return createCharacter(idx + 1, {
      id: entry.id,
      actorId,
      referenceAssetId: entry.reference_asset ?? null,
      card: {
        name: asString(card.name, `Character ${idx + 1}`),
        description: asString(card.description),
        preservation: asString(card.preservation, "Preserve identity and fixed appearance throughout the video."),
        defaultPosition: asString(card.default_position),
        defaultPose: asString(card.default_pose),
        defaultEmotion: asString(card.default_emotion),
        defaultAppearance: asString(card.default_appearance),
        characterStyle: asString(card.character_style),
        stylePriority: card.style_priority === "character" ? "character" : "global",
        referenceUsage: asString(card.reference_usage, "Preserve identity and fixed appearance throughout the video."),
      },
      instance: {
        positionOverride: asString(inst.position_override),
        poseOverride: asString(inst.pose_override),
        emotionOverride: asString(inst.emotion_override),
        appearanceOverride: asString(inst.appearance_override),
      },
    });
  });

  const charNameById = new Map(characters.map((c) => [c.id, `${c.card.name} (${c.actorId})`]));
  const tracks: TimelineTrack[] = [];

  for (const track of legacy.tracks ?? []) {
    const rawClips = track.clips ?? [];
    if (track.type === "actor") {
      const mappedClips: TimelineClip[] = rawClips.map((clip) => {
        const f = clip.fields ?? {};
        const actionType = asString(f.action_type, "body");
        const kind = (["body", "expression", "gaze", "speech"].includes(actionType)
          ? actionType
          : "body") as ClipKind;
        const continuityMode =
          f.audio_only_context === true
            ? "audio"
            : f.use_previous_context === false
              ? "off"
              : "full";
        return createClip(kind, asNumber(f.start_time, 0), asNumber(f.end_time, 1), {
          id: clip.id || createId("clip"),
          content: asString(f.action ?? f.content),
          quality: asString(f.quality),
          result: asString(f.result),
          targetActorId: clip.target ?? null,
          continuityMode,
          speech:
            kind === "speech"
              ? {
                  language: asString(clip.language?.language, "English"),
                  variant: asString(clip.language?.variant),
                  accent: asString(clip.language?.accent),
                  pronunciation: asString(clip.language?.pronunciation),
                  delivery: asString(f.delivery),
                  speechType:
                    f.speech_type === "off-screen voiceover" ? "off-screen voiceover" : "on-screen",
                }
              : null,
          reference: clip.reference?.asset
            ? {
                assetId: asString(clip.reference.asset),
                role: "motion",
                trimStart:
                  clip.reference.trim_start !== undefined
                    ? asNumber(clip.reference.trim_start)
                    : undefined,
                trimEnd:
                  clip.reference.trim_end !== undefined
                    ? asNumber(clip.reference.trim_end)
                    : undefined,
                resizeToTarget:
                  clip.reference.resize_to_target !== undefined
                    ? Boolean(clip.reference.resize_to_target)
                    : true,
                personId: asString(clip.reference.person_id) || undefined,
                personDescription: asString(clip.reference.person_description) || undefined,
              }
            : null,
          cachedResult: clip.cached_result?.asset
            ? {
                assetId: asString(clip.cached_result.asset),
                version: asNumber(clip.cached_result.version, 1),
              }
            : null,
        });
      });
      tracks.push({
        id: track.id,
        name: charNameById.get(track.owner ?? "") ?? track.id,
        type: "actor",
        ownerId: track.owner ?? null,
        clips: mappedClips,
      });
    } else if (track.type === "environment") {
      tracks.push({
        id: track.id,
        name: "Environment",
        type: "environment",
        ownerId: null,
        clips: rawClips.map((clip) => {
          const f = clip.fields ?? {};
          return createClip("environment", asNumber(f.start_time, 0), asNumber(f.end_time, 1), {
            id: clip.id || createId("clip"),
            content: asString(f.change ?? f.content),
            quality: asString(f.quality),
            result: asString(f.result),
            reference: clip.reference?.asset
              ? {
                  assetId: asString(clip.reference.asset),
                  role: "environment",
                  trimStart: clip.reference.trim_start !== undefined ? asNumber(clip.reference.trim_start) : undefined,
                  trimEnd: clip.reference.trim_end !== undefined ? asNumber(clip.reference.trim_end) : undefined,
                  resizeToTarget: clip.reference.resize_to_target !== undefined ? Boolean(clip.reference.resize_to_target) : true,
                }
              : null,
          });
        }),
      });
    } else {
      const grouped = new Map<"camera" | "lighting" | "audio", TimelineClip[]>();
      for (const clip of rawClips) {
        const f = clip.fields ?? {};
        const sysType = (["camera", "lighting", "audio"].includes(clip.type)
          ? clip.type
          : "camera") as "camera" | "lighting" | "audio";
        const content =
          sysType === "camera"
            ? [asString(f.composition), asString(f.movement), asString(f.lens), asString(f.content)]
                .filter(Boolean)
                .join(" ")
            : sysType === "lighting"
              ? asString(f.lighting ?? f.content)
              : asString(f.audio ?? f.content);
        const role: ReferenceRole = sysType;
        const mapped = createClip(sysType, asNumber(f.start_time, 0), asNumber(f.end_time, 1), {
          id: clip.id || createId("clip"),
          content,
          quality: asString(f.quality),
          result: asString(f.result),
          audioType:
            sysType === "audio"
              ? ((asString(f.audio_type, "ambient") as AudioCategory) || "ambient")
              : undefined,
          reference: clip.reference?.asset
            ? {
                assetId: asString(clip.reference.asset),
                role,
                trimStart: clip.reference.trim_start !== undefined ? asNumber(clip.reference.trim_start) : undefined,
                trimEnd: clip.reference.trim_end !== undefined ? asNumber(clip.reference.trim_end) : undefined,
                resizeToTarget: clip.reference.resize_to_target !== undefined ? Boolean(clip.reference.resize_to_target) : true,
              }
            : null,
        });
        const list = grouped.get(sysType) ?? [];
        list.push(mapped);
        grouped.set(sysType, list);
      }
      for (const [sysType, clips] of grouped.entries()) {
        tracks.push({
          id: `${track.id}_${sysType}`,
          name: sysType[0].toUpperCase() + sysType.slice(1),
          type: sysType,
          ownerId: null,
          clips,
        });
      }
    }
  }

  for (const reqType of ["camera", "lighting", "environment", "audio"] as const) {
    if (!tracks.some((t) => t.type === reqType)) {
      tracks.push({
        id: `track_${reqType}`,
        name: reqType[0].toUpperCase() + reqType.slice(1),
        type: reqType,
        ownerId: null,
        clips: [],
      });
    }
  }

  const styleCard = legacy.style?.card ?? {};
  const envCard = legacy.environment?.card ?? {};
  const envInst = legacy.environment?.instance ?? {};
  const jobExt = (legacy.extensions?.generation_job as Record<string, unknown> | undefined) ?? {};
  const aspectRatioRaw = asString(jobExt.aspect_ratio, "16:9") as AspectRatio;

  return {
    format: LARKSPUR_PROJECT_FORMAT,
    version: LARKSPUR_PROJECT_VERSION,
    project: {
      id: asString(legacy.project?.id, createId("proj")),
      name: asString(legacy.project?.name, "Imported MiniMax H3 Project"),
      description: "Imported from legacy ComfyUI MiniMax H3 Director Project v1",
      durationSeconds: asNumber(legacy.project?.duration_seconds, 5),
      aspectRatio: VALID_ASPECT_RATIOS.has(aspectRatioRaw) ? aspectRatioRaw : "16:9",
      promptLanguage,
      defaultTargetId: "minimax-h3",
    },
    assets,
    characters,
    style: {
      style: asString(styleCard.style),
      rendering: asString(styleCard.rendering),
      colorPalette: asString(styleCard.color_palette),
      texture: asString(styleCard.texture),
      referenceAssetId: legacy.style?.reference_asset ?? null,
      referenceUsage: asString(
        styleCard.reference_usage,
        "Use the picture for visual style only without copying subject identity.",
      ),
    },
    environment: {
      card: {
        name: asString(envCard.name, "Environment"),
        location: asString(envCard.location),
        defaultTimeWeather: asString(envCard.default_time_weather),
        defaultBackground: asString(envCard.default_background),
        defaultAtmosphere: asString(envCard.default_atmosphere),
        preservation: asString(envCard.preservation, "Preserve the defined environment appearance and spatial layout."),
        referenceUsage: asString(envCard.reference_usage, "Use the picture for location and spatial layout only."),
      },
      instance: {
        locationOverride: asString(envInst.location_override),
        timeWeatherOverride: asString(envInst.time_weather_override),
        backgroundOverride: asString(envInst.background_override),
        atmosphereOverride: asString(envInst.atmosphere_override),
      },
      referenceAssetId: legacy.environment?.reference_asset ?? null,
    },
    tracks,
    targetSettings: {
      "minimax-h3": {
        promptFormat: "Ref",
        megapixels: asNumber(jobExt.megapixels, 0.98),
        continuitySeconds: asNumber(jobExt.continuity_seconds, 0.8),
        seed: asNumber(jobExt.seed, 0),
        scheduler: asString(jobExt.scheduler, "simple"),
        steps: asNumber(jobExt.steps, 30),
        denoise: asNumber(jobExt.denoise, 1.0),
        refImageSize: asString(jobExt.ref_image_size, "match"),
        emptySections: asString(jobExt.empty_sections, "自动补全"),
      },
    },
    promptOverrides: {},
    extensions: legacy.extensions,
  };
}

export function loadProjectFromUnknownJson(raw: unknown): ProjectIR {
  const obj = raw as Record<string, unknown> | null;
  if (!obj || typeof obj !== "object") {
    throw new Error("Project JSON must be an object");
  }
  if (obj.format === "minimax-h3-director-project") {
    return importLegacyH3Project(obj);
  }
  if (obj.format === LARKSPUR_PROJECT_FORMAT) {
    const project = structuredClone(obj) as unknown as ProjectIR;
    project.targetSettings ||= {};
    project.promptOverrides ||= {};
    assertValidProjectIR(project);
    return project;
  }
  throw new Error(`Unrecognized project format: ${String(obj.format)}`);
}
