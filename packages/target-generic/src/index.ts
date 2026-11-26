import {
  assertValidProjectIR,
  LARKSPUR_BUNDLE_FORMAT,
  LARKSPUR_BUNDLE_VERSION,
  sha256Hex,
  stableJsonStringify,
  type AspectRatio,
  type CompiledJobBundle,
  type CompiledMediaReference,
  type CompiledProjectResult,
  type CompiledSegment,
  type ModelTargetPlugin,
  type ProjectIR,
  type TargetCapabilities,
  type TargetSettingField,
} from "@larkspur/ir";

export const GENERIC_TARGET_ID = "generic-cinematic" as const;

export interface GenericCinematicSettings {
  fps: number;
  maxSegmentSeconds: number;
  resolutionTier: "480p" | "720p" | "1080p";
  outputFormat: "narrative" | "storyboard-markdown" | "structured-json";
  includeAudioNotes: boolean;
}

export const GENERIC_DEFAULT_SETTINGS: GenericCinematicSettings = {
  fps: 24,
  maxSegmentSeconds: 8,
  resolutionTier: "720p",
  outputFormat: "narrative",
  includeAudioNotes: true,
};

const ASPECT_NUM: Record<AspectRatio, [number, number]> = {
  "16:9": [16, 9],
  "9:16": [9, 16],
  "1:1": [1, 1],
  "4:3": [4, 3],
  "3:4": [3, 4],
  "3:2": [3, 2],
  "2:3": [2, 3],
  "21:9": [21, 9],
};

function computeGenericSize(tier: GenericCinematicSettings["resolutionTier"], ratio: AspectRatio): [number, number] {
  const shortEdge = tier === "1080p" ? 1080 : tier === "480p" ? 480 : 720;
  const [rw, rh] = ASPECT_NUM[ratio] ?? [16, 9];
  const scale = rw >= rh ? shortEdge / rh : shortEdge / rw;
  return [Math.round((rw * scale) / 16) * 16, Math.round((rh * scale) / 16) * 16];
}

function resolveGenericSettings(raw?: Record<string, unknown>): GenericCinematicSettings {
  const s = raw ?? {};
  const fpsVal = Number(s.fps);
  const maxSeg = Number(s.maxSegmentSeconds);
  return {
    fps: [16, 24, 25, 30].includes(fpsVal) ? fpsVal : 24,
    maxSegmentSeconds: Number.isFinite(maxSeg) && maxSeg >= 1 ? Math.min(60, maxSeg) : 8,
    resolutionTier: s.resolutionTier === "1080p" || s.resolutionTier === "480p" ? s.resolutionTier : "720p",
    outputFormat:
      s.outputFormat === "storyboard-markdown" || s.outputFormat === "structured-json"
        ? s.outputFormat
        : "narrative",
    includeAudioNotes: s.includeAudioNotes !== false,
  };
}

function replaceActors(text: string, actorMap: Record<string, string>): string {
  return text
    .replace(/\{(actor_[1-9][0-9]*)\}/g, (_, id: string) => actorMap[id] ?? id)
    .replace(/\{(person_[1-9][0-9]*)\}/g, "$1");
}

const GENERIC_CAPABILITIES: TargetCapabilities = {
  fpsOptions: [16, 24, 25, 30],
  defaultFps: 24,
  frameAlignmentDescription: "Flexible integer FPS with 16px resolution step (model-agnostic prose/storyboard/JSON)",
  resolutionStep: 16,
  maxSegmentSeconds: 60,
  supportsMultiSegment: true,
  supportsContextLock: false,
  supportsCharacterRefImages: true,
  supportsStyleRefImage: true,
  supportsEnvironmentRefImage: true,
  supportsFirstLastFrame: false,
  maxRefVideosPerSegment: 4,
  maxRefAudiosPerSegment: 4,
  supportedModes: ["Narrative", "StoryboardMarkdown", "StructuredJSON"],
};

const GENERIC_SETTINGS_SCHEMA: TargetSettingField[] = [
  {
    key: "fps",
    label: "FPS",
    type: "select",
    options: [
      { value: "16", label: "16 fps (Wan / Open-Sora)" },
      { value: "24", label: "24 fps (Cinema / LTX)" },
      { value: "25", label: "25 fps (PAL)" },
      { value: "30", label: "30 fps (Web)" },
    ],
  },
  {
    key: "maxSegmentSeconds",
    label: "Max Segment Duration (s)",
    type: "number",
    min: 1,
    max: 60,
    step: 1,
  },
  {
    key: "resolutionTier",
    label: "Resolution Tier",
    type: "select",
    options: [
      { value: "480p", label: "480p Draft" },
      { value: "720p", label: "720p Standard" },
      { value: "1080p", label: "1080p Full HD" },
    ],
  },
  {
    key: "outputFormat",
    label: "Output Dialect",
    type: "select",
    options: [
      { value: "narrative", label: "Cinematic Narrative Prose" },
      { value: "storyboard-markdown", label: "Beat-by-Beat Storyboard Markdown" },
      { value: "structured-json", label: "Structured Director JSON" },
    ],
  },
  {
    key: "includeAudioNotes",
    label: "Include Audio & Dialogue Cues",
    type: "boolean",
  },
];

export const genericCinematicTarget: ModelTargetPlugin = {
  id: GENERIC_TARGET_ID,
  name: "Generic Cinematic (Model-Agnostic)",
  vendor: "Larkspur Open Target",
  description:
    "Universal video prompt target for Wan, LTX-Video, Kling, Seedance, Sora, Veo, or custom LLM workflows.",
  capabilities: GENERIC_CAPABILITIES,
  defaultSettings: { ...GENERIC_DEFAULT_SETTINGS },
  settingsSchema: GENERIC_SETTINGS_SCHEMA,

  compile(project: ProjectIR, rawSettings?: Record<string, unknown>): CompiledProjectResult {
    assertValidProjectIR(project);
    const settings = resolveGenericSettings({
      ...(project.targetSettings[GENERIC_TARGET_ID] ?? {}),
      ...(rawSettings ?? {}),
    });
    const chinese = project.project.promptLanguage === "zh";
    const [width, height] = computeGenericSize(settings.resolutionTier, project.project.aspectRatio);
    const assetMap = new Map(project.assets.map((a) => [a.id, a]));
    const actorMap: Record<string, string> = {};
    const charNameById = new Map<string, string>();
    for (const char of project.characters) {
      const display = char.card.name.trim() || char.actorId;
      actorMap[char.actorId] = display;
      charNameById.set(char.id, display);
    }

    const totalDuration = project.project.durationSeconds;
    const segCount = Math.max(1, Math.ceil(totalDuration / settings.maxSegmentSeconds));
    const overrides = project.promptOverrides[GENERIC_TARGET_ID] ?? {};

    const baseRefs: CompiledMediaReference[] = [];
    let picSlot = 1;
    for (const char of project.characters) {
      const asset = char.referenceAssetId ? assetMap.get(char.referenceAssetId) : undefined;
      if (asset) {
        baseRefs.push({
          slotType: "image",
          slotIndex: picSlot++,
          label: `Image ${picSlot - 1}`,
          assetId: asset.id,
          assetPath: asset.path,
          role: `character:${char.card.name || char.actorId}`,
          usage: char.card.referenceUsage,
        });
      }
    }
    if (project.style.referenceAssetId && assetMap.has(project.style.referenceAssetId)) {
      const asset = assetMap.get(project.style.referenceAssetId)!;
      baseRefs.push({
        slotType: "image",
        slotIndex: picSlot++,
        label: `Image ${picSlot - 1}`,
        assetId: asset.id,
        assetPath: asset.path,
        role: "style",
        usage: project.style.referenceUsage,
      });
    }
    if (project.environment.referenceAssetId && assetMap.has(project.environment.referenceAssetId)) {
      const asset = assetMap.get(project.environment.referenceAssetId)!;
      baseRefs.push({
        slotType: "image",
        slotIndex: picSlot++,
        label: `Image ${picSlot - 1}`,
        assetId: asset.id,
        assetPath: asset.path,
        role: "environment",
        usage: project.environment.card.referenceUsage,
      });
    }

    const segments: CompiledSegment[] = [];
    for (let i = 0; i < segCount; i += 1) {
      const startSeconds = Number((i * settings.maxSegmentSeconds).toFixed(3));
      const endSeconds = Number(Math.min(totalDuration, (i + 1) * settings.maxSegmentSeconds).toFixed(3));
      const startFrame = Math.round(startSeconds * settings.fps);
      const endFrame = Math.max(startFrame + 1, Math.round(endSeconds * settings.fps));
      const requestedFrames = endFrame - startFrame;

      const beats: Array<{
        start: number;
        end: number;
        category: string;
        owner: string;
        text: string;
      }> = [];

      for (const track of project.tracks) {
        for (const clip of track.clips) {
          if (clip.endTime <= startSeconds + 1e-6 || clip.startTime >= endSeconds - 1e-6) continue;
          if (!settings.includeAudioNotes && clip.kind === "audio") continue;
          const localStart = Number(Math.max(0, clip.startTime - startSeconds).toFixed(2));
          const localEnd = Number(Math.min(endSeconds - startSeconds, clip.endTime - startSeconds).toFixed(2));
          const owner =
            track.type === "actor" && track.ownerId
              ? charNameById.get(track.ownerId) ?? track.name
              : track.name;
          let text = replaceActors(clip.content.trim(), actorMap);
          if (clip.kind === "speech" && text) {
            const lang = clip.speech?.language || "English";
            const delivery = clip.speech?.delivery ? ` (${replaceActors(clip.speech.delivery, actorMap)})` : "";
            text = `${owner} speaks [${lang}]${delivery}: "${text}"`;
          }
          if (clip.quality.trim()) {
            text = `${text}${text ? ". " : ""}${replaceActors(clip.quality.trim(), actorMap)}`;
          }
          if (clip.result.trim()) {
            text = `${text}${text ? " -> " : ""}${replaceActors(clip.result.trim(), actorMap)}`;
          }
          if (text) {
            beats.push({
              start: localStart,
              end: localEnd,
              category: clip.kind,
              owner,
              text,
            });
          }
        }
      }
      beats.sort((a, b) => a.start - b.start || a.end - b.end);

      const styleSummary = [
        project.style.style,
        project.style.rendering,
        project.style.colorPalette,
        project.style.texture,
      ]
        .filter(Boolean)
        .map((s) => replaceActors(s, actorMap))
        .join(", ");
      const envSummary = [
        project.environment.instance.locationOverride || project.environment.card.location,
        project.environment.instance.timeWeatherOverride || project.environment.card.defaultTimeWeather,
        project.environment.instance.backgroundOverride || project.environment.card.defaultBackground,
        project.environment.instance.atmosphereOverride || project.environment.card.defaultAtmosphere,
      ]
        .filter(Boolean)
        .map((s) => replaceActors(s, actorMap))
        .join("; ");
      const castSummary = project.characters
        .map((c) => {
          const desc = c.card.description ? `: ${replaceActors(c.card.description, actorMap)}` : "";
          return `${c.card.name || c.actorId}${desc}`;
        })
        .join(" | ");

      let nativePrompt: string;
      if (settings.outputFormat === "structured-json") {
        nativePrompt = JSON.stringify(
          {
            segment: i + 1,
            durationSeconds: Number((endSeconds - startSeconds).toFixed(2)),
            style: styleSummary,
            environment: envSummary,
            cast: project.characters.map((c) => ({
              actorId: c.actorId,
              name: c.card.name,
              description: c.card.description,
            })),
            beats,
          },
          null,
          2,
        );
      } else if (settings.outputFormat === "storyboard-markdown") {
        const lines = [
          `### Shot ${i + 1} (${startSeconds}s – ${endSeconds}s)`,
          styleSummary ? `- **Style**: ${styleSummary}` : "",
          envSummary ? `- **Setting**: ${envSummary}` : "",
          castSummary ? `- **Cast**: ${castSummary}` : "",
          "",
          ...beats.map((b) => `- **[${b.start}s–${b.end}s | ${b.category}]** ${b.text}`),
        ].filter((line, idx, arr) => line !== "" || (idx > 0 && arr[idx - 1] !== ""));
        nativePrompt = lines.join("\n").trim();
      } else {
        const intro = chinese
          ? [
              styleSummary ? `画面风格：${styleSummary}。` : "",
              envSummary ? `场景环境：${envSummary}。` : "",
              castSummary ? `出镜人物：${castSummary}。` : "",
            ]
          : [
              styleSummary ? `Visual style: ${styleSummary}.` : "",
              envSummary ? `Setting: ${envSummary}.` : "",
              castSummary ? `Subjects: ${castSummary}.` : "",
            ];
        const beatLines = beats.map((b) =>
          chinese ? `[${b.start}s-${b.end}s] ${b.text}` : `[${b.start}s-${b.end}s] ${b.text}`,
        );
        nativePrompt = [...intro.filter(Boolean), ...beatLines].join(" ");
      }

      const overrideEntry = overrides[i];
      const hasOverride = Boolean(overrideEntry?.prompt?.trim());

      segments.push({
        plan: {
          segmentIndex: i,
          startSeconds,
          endSeconds,
          startFrame,
          endFrame,
          requestedFrames,
          lockedFrames: 0,
          generationFrames: requestedFrames,
          trailingFrames: 0,
          visibleDurationSeconds: endSeconds - startSeconds,
          generationDurationSeconds: endSeconds - startSeconds,
          contextMode: "off",
        },
        mode:
          settings.outputFormat === "storyboard-markdown"
            ? "StoryboardMarkdown"
            : settings.outputFormat === "structured-json"
              ? "StructuredJSON"
              : "Narrative",
        width,
        height,
        fps: settings.fps,
        nativePrompt,
        effectivePrompt: hasOverride ? overrideEntry!.prompt.trim() : nativePrompt,
        hasOverride,
        overrideSource: hasOverride ? overrideEntry?.source ?? "manual" : undefined,
        references: baseRefs,
        cachedResult: null,
        warnings: [],
      });
    }

    const sourceHash = sha256Hex(
      stableJsonStringify({
        targetId: GENERIC_TARGET_ID,
        settings,
        segments: segments.map((s) => ({ index: s.plan.segmentIndex, nativePrompt: s.nativePrompt })),
      }),
    );

    const combinedPreviewText = segments
      .map(
        (seg) =>
          `========== Segment ${seg.plan.segmentIndex + 1}/${segments.length} (${seg.mode} · ${seg.width}x${seg.height}@${seg.fps}fps) ==========\n${seg.effectivePrompt}`,
      )
      .join("\n\n");

    return {
      targetId: GENERIC_TARGET_ID,
      targetName: "Generic Cinematic (Model-Agnostic)",
      sourceHash,
      fps: settings.fps,
      width,
      height,
      mode: segments[0]?.mode ?? "Narrative",
      totalDurationSeconds: totalDuration,
      totalVisibleFrames: segments.reduce((sum, s) => sum + s.plan.requestedFrames, 0),
      segments,
      combinedPreviewText,
      warnings: [],
      targetMetadata: { settings },
    };
  },

  exportBundle(
    project: ProjectIR,
    compiled: CompiledProjectResult,
    rawSettings?: Record<string, unknown>,
  ): CompiledJobBundle {
    const settings = resolveGenericSettings({
      ...(project.targetSettings[GENERIC_TARGET_ID] ?? {}),
      ...(rawSettings ?? {}),
    });
    return {
      format: LARKSPUR_BUNDLE_FORMAT,
      version: LARKSPUR_BUNDLE_VERSION,
      exportedAt: new Date().toISOString(),
      projectId: project.project.id,
      projectName: project.project.name,
      targetId: compiled.targetId,
      targetName: compiled.targetName,
      sourceHash: compiled.sourceHash,
      settings: { ...settings },
      video: {
        mode: compiled.mode,
        fps: compiled.fps,
        width: compiled.width,
        height: compiled.height,
        aspectRatio: project.project.aspectRatio,
        totalDurationSeconds: compiled.totalDurationSeconds,
        totalVisibleFrames: compiled.totalVisibleFrames,
      },
      assets: project.assets,
      segments: compiled.segments.map((seg) => ({
        segmentIndex: seg.plan.segmentIndex,
        startSeconds: seg.plan.startSeconds,
        endSeconds: seg.plan.endSeconds,
        startFrame: seg.plan.startFrame,
        endFrame: seg.plan.endFrame,
        visibleFrames: seg.plan.requestedFrames,
        lockedFrames: seg.plan.lockedFrames,
        generationFrames: seg.plan.generationFrames,
        trailingFrames: seg.plan.trailingFrames,
        contextMode: seg.plan.contextMode,
        prompt: seg.effectivePrompt,
        nativePrompt: seg.nativePrompt,
        hasOverride: seg.hasOverride,
        references: seg.references,
        cachedResult: null,
      })),
      runnerHints: {
        generic: {
          outputFormat: settings.outputFormat,
          resolutionTier: settings.resolutionTier,
        },
      },
    };
  },
};
