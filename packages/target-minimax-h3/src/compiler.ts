import {
  assertValidProjectIR,
  LARKSPUR_BUNDLE_FORMAT,
  LARKSPUR_BUNDLE_VERSION,
  sha256Hex,
  stableJsonStringify,
  type CompiledJobBundle,
  type CompiledMediaReference,
  type CompiledProjectResult,
  type CompiledSegment,
  type MediaAsset,
  type ProjectIR,
  type PromptValidationResult,
  type TimelineClip,
  type TimelineTrack,
} from "@larkspur/ir";
import { H3_FPS, H3_REVIEW_SECTIONS, H3_TARGET_ID, resolveH3Settings, type MiniMaxH3Settings } from "./capabilities.js";
import {
  h3FrameAlignedProject,
  h3PersistentState,
  h3SegmentContextMode,
  h3SegmentFramePlan,
  h3SegmentRanges,
  h3SliceProjectForSegment,
} from "./planner.js";
import {
  h3ActorState,
  h3BindActorTokens,
  h3CardDescription,
  h3ClipHasContent,
  h3FrameIndex,
  h3LowerFirst,
  h3PromptText,
  h3ReferenceText,
  h3Resolved,
  h3Sentence,
  h3StartsWithActor,
  h3SummaryClause,
  h3Text,
  h3Time,
  h3VideoLength,
  h3VideoSize,
} from "./utils.js";

const REVIEW_MEDIA_PATTERN = /<(Subject|Picture|Video|Audio) ([1-9][0-9]*)>/g;
const UNRESOLVED_ACTOR_PATTERN = /\{actor_[1-9][0-9]*\}/;

export function extractH3MediaLabels(prompt: string): Record<"Subject" | "Picture" | "Video" | "Audio", number[]> {
  const labels: Record<"Subject" | "Picture" | "Video" | "Audio", Set<number>> = {
    Subject: new Set(),
    Picture: new Set(),
    Video: new Set(),
    Audio: new Set(),
  };
  for (const match of prompt.matchAll(REVIEW_MEDIA_PATTERN)) {
    const kind = match[1] as "Subject" | "Picture" | "Video" | "Audio";
    labels[kind].add(Number(match[2]));
  }
  return {
    Subject: [...labels.Subject].sort((a, b) => a - b),
    Picture: [...labels.Picture].sort((a, b) => a - b),
    Video: [...labels.Video].sort((a, b) => a - b),
    Audio: [...labels.Audio].sort((a, b) => a - b),
  };
}

export function validateH3PromptOverride(originalPrompt: string, candidatePrompt: string): PromptValidationResult {
  const errors: string[] = [];
  const trimmed = candidatePrompt.trim();
  if (!trimmed) {
    return { valid: false, errors: ["Override prompt cannot be empty"] };
  }
  const positions = H3_REVIEW_SECTIONS.map((section) => trimmed.indexOf(`${section}:`));
  const hasAll = positions.every((pos) => pos >= 0);
  const inOrder = positions.every((pos, idx) => idx === 0 || pos > positions[idx - 1]);
  if (!hasAll || !inOrder) {
    errors.push(`Missing or out-of-order Ref2VA six sections (${H3_REVIEW_SECTIONS.join(" -> ")})`);
  }
  if (UNRESOLVED_ACTOR_PATTERN.test(trimmed)) {
    errors.push("Contains unresolved {actor_N} placeholder");
  }
  if (!trimmed.includes("[Shot 1]")) {
    errors.push("Missing required [Shot 1] marker inside detailed_description");
  }
  const expectedLabels = extractH3MediaLabels(originalPrompt);
  const actualLabels = extractH3MediaLabels(trimmed);
  if (stableJsonStringify(expectedLabels) !== stableJsonStringify(actualLabels)) {
    errors.push(
      `Modified immutable media labels: expected ${JSON.stringify(expectedLabels)}, got ${JSON.stringify(actualLabels)}`,
    );
  }
  return { valid: errors.length === 0, errors };
}

function speakerIdsForProject(project: ProjectIR): Map<string, string> {
  const events: Array<{ start: number; trackIdx: number; clipIdx: number; ownerId: string }> = [];
  project.tracks.forEach((track, trackIdx) => {
    if (track.type !== "actor" || !track.ownerId) return;
    track.clips.forEach((clip, clipIdx) => {
      if (clip.kind === "speech" && h3PromptText(clip.content)) {
        events.push({ start: clip.startTime, trackIdx, clipIdx, ownerId: track.ownerId! });
      }
    });
  });
  events.sort((a, b) => a.start - b.start || a.trackIdx - b.trackIdx || a.clipIdx - b.clipIdx);
  const map = new Map<string, string>();
  for (const event of events) {
    if (!map.has(event.ownerId)) {
      map.set(event.ownerId, `S${map.size + 1}`);
    }
  }
  return map;
}

interface SemanticMediaSummary {
  clipInstructions: Map<string, string>;
  motionDefinitions: string;
  motionRetentions: string;
  motionSummary: string;
  videoRefs: CompiledMediaReference[];
  audioRefs: CompiledMediaReference[];
  warnings: string[];
}

function buildSemanticMediaReferences(
  segmentProject: ProjectIR,
  assetMap: Map<string, MediaAsset>,
  actorMacroByCharId: Map<string, string>,
  firstSubjectNumber: number,
  prefixDuration: number,
  chinese: boolean,
): SemanticMediaSummary {
  const clipInstructions = new Map<string, string>();
  const defLines: string[] = [];
  const retLines: string[] = [];
  const summaryParts: string[] = [];
  const videoRefs: CompiledMediaReference[] = [];
  const audioRefs: CompiledMediaReference[] = [];
  const warnings: string[] = [];

  const videoSlotByAssetKey = new Map<string, { videoNum: number; subjectNum: number }>();
  let nextSubject = firstSubjectNumber;
  let nextVideo = 1;
  let nextAudio = 1;

  for (const track of segmentProject.tracks) {
    for (const clip of track.clips) {
      const ref = clip.reference;
      if (!ref) continue;
      const asset = assetMap.get(ref.assetId);
      if (!asset) continue;

      if (ref.role === "audio" || asset.kind === "audio") {
        const audioNum = nextAudio;
        nextAudio += 1;
        const subjectNum = nextSubject;
        nextSubject += 1;
        audioRefs.push({
          slotType: "audio",
          slotIndex: audioNum,
          label: `<Audio ${audioNum}>`,
          assetId: asset.id,
          assetPath: asset.path,
          role: "audio",
          usage: "Audio semantic reference",
          trimStart: ref.trimStart,
          trimEnd: ref.trimEnd,
        });
        defLines.push(
          chinese
            ? `<Subject ${subjectNum}>是来自<Audio ${audioNum}>的音频参考。`
            : `<Subject ${subjectNum}> is the audio reference derived from <Audio ${audioNum}>.`,
        );
        retLines.push(
          chinese
            ? `<Subject ${subjectNum}>（出现在[Shot 1]）：partially_preserved - 仅参考音频节奏与声学特征。`
            : `<Subject ${subjectNum}> (appears in [Shot 1]): partially_preserved - Reference only the audio cadence and acoustic qualities.`,
        );
        clipInstructions.set(
          clip.id,
          chinese ? `音频参考<Audio ${audioNum}>。` : `Reference audio from <Audio ${audioNum}>.`,
        );
        continue;
      }

      const key = `${asset.id}|${ref.trimStart ?? ""}|${ref.trimEnd ?? ""}|${ref.role}`;
      let slot = videoSlotByAssetKey.get(key);
      if (!slot) {
        slot = { videoNum: nextVideo, subjectNum: nextSubject };
        videoSlotByAssetKey.set(key, slot);
        nextVideo += 1;
        nextSubject += 1;
        videoRefs.push({
          slotType: "video",
          slotIndex: slot.videoNum,
          label: `<Video ${slot.videoNum}>`,
          assetId: asset.id,
          assetPath: asset.path,
          role: ref.role,
          usage: `${ref.role} semantic reference video`,
          trimStart: ref.trimStart,
          trimEnd: ref.trimEnd,
          resizeToTarget: ref.resizeToTarget ?? true,
          personId: ref.personId,
          personDescription: ref.personDescription,
        });
        const roleLabelZh: Record<string, string> = {
          motion: "动作与表演",
          camera: "镜头运动与构图",
          lighting: "灯光变化",
          environment: "环境表现",
        };
        const roleLabelEn: Record<string, string> = {
          motion: "body motion and performance",
          camera: "camera movement and framing",
          lighting: "lighting",
          environment: "environment appearance",
        };
        defLines.push(
          chinese
            ? `<Subject ${slot.subjectNum}>是来自<Video ${slot.videoNum}>的${roleLabelZh[ref.role] ?? ref.role}参考。`
            : `<Subject ${slot.subjectNum}> is the ${roleLabelEn[ref.role] ?? ref.role} reference derived from <Video ${slot.videoNum}>.`,
        );
        retLines.push(
          chinese
            ? `<Subject ${slot.subjectNum}>（出现在[Shot 1]）：partially_preserved - 仅保留<Video ${slot.videoNum}>的${roleLabelZh[ref.role] ?? ref.role}。`
            : `<Subject ${slot.subjectNum}> (appears in [Shot 1]): partially_preserved - Preserve only the ${roleLabelEn[ref.role] ?? ref.role} from <Video ${slot.videoNum}>.`,
        );
        summaryParts.push(
          chinese
            ? `以<Video ${slot.videoNum}>提供${roleLabelZh[ref.role] ?? ref.role}参考。`
            : `It transfers ${roleLabelEn[ref.role] ?? ref.role} from <Video ${slot.videoNum}>.`,
        );
      }

      const startT = h3Time(clip.startTime + prefixDuration);
      const endT = h3Time(clip.endTime + prefixDuration);
      if (ref.role === "motion" && track.type === "actor" && track.ownerId) {
        const actorToken = actorMacroByCharId.get(track.ownerId) ?? "{actor_1}";
        const sourcePerson = ref.personId
          ? chinese
            ? `<Video ${slot.videoNum}>中的${ref.personId}（${ref.personDescription || "源人物"}）`
            : `${ref.personId} (${ref.personDescription || "source performer"}) in <Video ${slot.videoNum}>`
          : chinese
            ? `<Video ${slot.videoNum}>中的源表演者`
            : `the source performer in <Video ${slot.videoNum}>`;
        clipInstructions.set(
          clip.id,
          chinese
            ? `从${startT}秒到${endT}秒，将${sourcePerson}替换为${actorToken}并完整迁移其动作、表情与节奏。`
            : `From ${startT} to ${endT} seconds, replace ${sourcePerson} with ${actorToken} while transferring the full body action, facial expression, and timing.`,
        );
      } else {
        clipInstructions.set(
          clip.id,
          chinese
            ? `从${startT}秒到${endT}秒，遵循<Video ${slot.videoNum}>的${ref.role}参考。`
            : `From ${startT} to ${endT} seconds, follow the ${ref.role} reference from <Video ${slot.videoNum}>.`,
        );
      }
    }
  }

  if (videoRefs.length > 3) {
    warnings.push(`Segment references ${videoRefs.length} videos; MiniMax H3 supports at most 3 reference videos per segment.`);
  }
  if (audioRefs.length > 3) {
    warnings.push(`Segment references ${audioRefs.length} audio tracks; MiniMax H3 supports at most 3 reference audios per segment.`);
  }

  return {
    clipInstructions,
    motionDefinitions: defLines.join("\n"),
    motionRetentions: retLines.join("\n"),
    motionSummary: summaryParts.join(" "),
    videoRefs,
    audioRefs,
    warnings,
  };
}

function renderClipText(
  track: TimelineTrack,
  clip: TimelineClip,
  actorNameByCharId: Map<string, string>,
  actorTokenByCharId: Map<string, string>,
  subjectLabelByCharId: Map<string, string>,
  speakerIdByCharId: Map<string, string>,
  timelineDuration: number,
  timeOffset: number,
  chinese: boolean,
): string {
  let content = h3PromptText(clip.content);
  let quality = h3Sentence(h3PromptText(clip.quality));
  let endState = h3PromptText(clip.result);

  if (
    (track.type === "camera" && clip.reference?.role === "camera") ||
    (track.type === "lighting" && clip.reference?.role === "lighting") ||
    (track.type === "environment" && clip.reference?.role === "environment")
  ) {
    content = "";
    quality = "";
    endState = "";
  }

  const parts: string[] = [];
  if (track.type === "actor" && track.ownerId) {
    const label = actorTokenByCharId.get(track.ownerId) ?? "{actor_1}";
    const charName = actorNameByCharId.get(track.ownerId) ?? "";
    endState = h3ActorState(label, h3PromptText(clip.result), "");
    if (content) {
      if (clip.kind === "speech") {
        const speech = clip.speech ?? {
          language: "English",
          variant: "",
          accent: "",
          pronunciation: "",
          delivery: "",
          speechType: "on-screen" as const,
        };
        const details = [speech.variant, speech.accent, speech.pronunciation]
          .map((v) => h3PromptText(v))
          .filter(Boolean)
          .join(", ");
        const speakerTag = `${subjectLabelByCharId.get(track.ownerId) ?? label} (${speakerIdByCharId.get(track.ownerId) ?? "S1"})`;
        let text: string;
        if (chinese) {
          const mode = speech.speechType === "off-screen voiceover" ? "以画外音说道" : "说道";
          const voice = details ? `，语音要求为${details}` : "";
          const delivery = h3Text(speech.delivery) ? `，说话方式为${h3Text(speech.delivery)}` : "";
          text = `${speakerTag}${mode}${voice}${delivery}：<d>[${speech.language || "Chinese"}] ${content}</d>`;
          if (speech.speechType === "off-screen voiceover") {
            text += `，同时${label}的嘴唇始终完全闭合`;
          }
        } else {
          const voice = details ? ` using ${details}` : "";
          const delivery = h3Text(speech.delivery) ? ` ${h3Text(speech.delivery)}` : "";
          const mode = speech.speechType === "off-screen voiceover" ? " says in an off-screen voiceover" : " says";
          text = `${speakerTag}${mode}${voice}${delivery}: <d>[${speech.language || "English"}] ${content}</d>`;
          if (speech.speechType === "off-screen voiceover") {
            text += ` while ${label}'s lips remain completely closed`;
          }
        }
        parts.push(h3Sentence(text));
      } else {
        let text = h3StartsWithActor(content, label, charName)
          ? content
          : chinese
            ? `${label}${content}`
            : `${label} ${content}`;
        if (clip.targetActorId && actorTokenByCharId.has(clip.targetActorId)) {
          const targetToken = actorTokenByCharId.get(clip.targetActorId)!;
          text += chinese ? `，动作对象为${targetToken}` : ` in relation to ${targetToken}`;
        }
        parts.push(h3Sentence(text));
      }
    }
  } else if (content) {
    let text: string;
    if (track.type === "environment") {
      text = chinese ? `环境发生变化：${content}` : `the environment changes: ${content}`;
    } else if (clip.kind === "lighting") {
      text = chinese ? `灯光发生变化：${content}` : `the lighting changes: ${content}`;
    } else if (clip.kind === "audio") {
      const aType = clip.audioType ?? "ambient";
      text = chinese ? `出现${aType}声音：${content}` : `the ${aType} sound is heard: ${content}`;
    } else {
      text = content;
    }
    parts.push(h3Sentence(text));
  }

  if (quality) parts.push(quality);
  if (endState) {
    parts.push(h3Sentence(chinese ? `随后，${endState}` : `Afterward, ${h3LowerFirst(endState)}`));
  }
  if (parts.length === 0) return "";

  const startTime = clip.startTime + timeOffset;
  const endTime = clip.endTime + timeOffset;
  const coversShot = startTime <= 1e-6 && endTime >= timelineDuration - 1e-6;
  const prefix =
    coversShot || !content
      ? ""
      : chinese
        ? `从${h3Time(startTime)}秒到${h3Time(endTime)}秒，`
        : `From ${h3Time(startTime)} to ${h3Time(endTime)} seconds, `;
  return prefix + parts.join(" ");
}

interface CompileSingleOptions {
  project: ProjectIR;
  settings: MiniMaxH3Settings;
  additionalInstructions: string;
  suppressInitialState: boolean;
  generationDuration: number;
  timelineOffset: number;
  continuation: boolean;
  lockedPrefixFrames: number;
}

function compileSingleH3Segment(options: CompileSingleOptions): {
  prompt: string;
  mode: string;
  width: number;
  height: number;
  length: number;
  references: CompiledMediaReference[];
  warnings: string[];
} {
  const {
    project,
    settings,
    additionalInstructions,
    suppressInitialState,
    generationDuration,
    timelineOffset,
    continuation,
    lockedPrefixFrames,
  } = options;
  const chinese = project.project.promptLanguage === "zh";
  const assetMap = new Map(project.assets.map((a) => [a.id, a]));
  const [width, height] = h3VideoSize(settings.megapixels, project.project.aspectRatio);
  const length = h3VideoLength(generationDuration);
  const actualDuration = length / H3_FPS;
  const warnings: string[] = [];

  const firstFrameAsset = settings.firstFrameAssetId ? assetMap.get(settings.firstFrameAssetId) : undefined;
  const lastFrameAsset = settings.lastFrameAssetId ? assetMap.get(settings.lastFrameAssetId) : undefined;

  let mode: string;
  if (settings.promptFormat === "Ref") {
    mode = "Ref2VA";
  } else if (firstFrameAsset && lastFrameAsset) {
    mode = "FL2VA";
  } else if (firstFrameAsset) {
    mode = "I2VA";
  } else if (lastFrameAsset) {
    mode = "L2VA";
  } else {
    mode = "T2VA";
  }

  const imageRefs: CompiledMediaReference[] = [];
  const pictureNumByAssetId = new Map<string, number>();

  function registerPicture(assetId: string | null | undefined, role: string, usage: string): number | null {
    if (!assetId) return null;
    const asset = assetMap.get(assetId);
    if (!asset) return null;
    const existing = pictureNumByAssetId.get(asset.id);
    if (existing !== undefined) return existing;
    const number = imageRefs.length + 1;
    pictureNumByAssetId.set(asset.id, number);
    imageRefs.push({
      slotType: "image",
      slotIndex: number,
      label: `<Picture ${number}>`,
      assetId: asset.id,
      assetPath: asset.path,
      role,
      usage,
    });
    return number;
  }

  const actorSubjects = new Map<string, number>();
  let nextSubject = 1;
  for (const char of project.characters) {
    if (char.referenceAssetId && assetMap.has(char.referenceAssetId)) {
      actorSubjects.set(char.id, nextSubject);
      nextSubject += 1;
    }
  }
  const styleSubject =
    project.style.referenceAssetId && assetMap.has(project.style.referenceAssetId) ? nextSubject++ : null;
  const envSubject =
    project.environment.referenceAssetId && assetMap.has(project.environment.referenceAssetId)
      ? nextSubject++
      : null;

  const actorLabels: Record<string, string> = {};
  const actorNameByCharId = new Map<string, string>();
  const actorTokenByCharId = new Map<string, string>();
  const subjectLabelByCharId = new Map<string, string>();
  project.characters.forEach((char, idx) => {
    const display = h3Text(char.card.name) || (chinese ? `人物${idx + 1}` : `Actor ${idx + 1}`);
    actorLabels[char.actorId] = display;
    actorNameByCharId.set(char.id, char.card.name);
    actorTokenByCharId.set(char.id, `{${char.actorId}}`);
    const subjNum = actorSubjects.get(char.id);
    if (subjNum !== undefined) {
      subjectLabelByCharId.set(char.id, `<Subject ${subjNum}>`);
    }
  });

  const speakerIds = speakerIdsForProject(project);
  const activeActorIds = new Set(
    project.tracks
      .filter((t) => t.type === "actor" && t.ownerId && t.clips.some((c) => h3ClipHasContent(c)))
      .map((t) => t.ownerId!),
  );

  const definitions = new Map<number, string>();
  const retentions = new Map<number, [string, string]>();
  const characterLines: string[] = [];

  for (const char of project.characters) {
    const label = actorTokenByCharId.get(char.id)!;
    const description = h3CardDescription(h3PromptText(char.card.description), char.card.name);
    const subjNum = actorSubjects.get(char.id);

    if (settings.promptFormat === "Ref" && subjNum !== undefined) {
      const picNum = registerPicture(
        char.referenceAssetId,
        `character:${char.card.name || char.actorId}`,
        char.card.referenceUsage || char.card.preservation,
      );
      let def = chinese
        ? `<Subject ${subjNum}>是${label}，其身份与外观来自<Picture ${picNum}>。`
        : `<Subject ${subjNum}> is ${label}, whose identity and appearance come from <Picture ${picNum}>.`;
      if (description) {
        def += chinese ? `${label}的外观为${description}` : ` ${label} is ${h3LowerFirst(description)}`;
      }
      definitions.set(subjNum, def);
      retentions.set(subjNum, [
        "fully_preserved",
        h3ReferenceText(char.card.preservation, chinese) ||
          (chinese ? "保留人物身份与外观。" : "Preserve identity and appearance."),
      ]);
    }

    const identity =
      subjNum !== undefined
        ? chinese
          ? `${label}由<Subject ${subjNum}>表示`
          : `${label} is represented by <Subject ${subjNum}>`
        : description
          ? chinese
            ? `${label}的外观为${description}`
            : `${label} is ${h3LowerFirst(description)}`
          : "";
    if (identity) characterLines.push(h3Sentence(identity));

    if (!suppressInitialState && !activeActorIds.has(char.id)) {
      const states = [
        h3ActorState(label, char.card.defaultPosition, char.instance.positionOverride, char.card.name),
        h3ActorState(label, char.card.defaultPose, char.instance.poseOverride, char.card.name),
        h3ActorState(label, char.card.defaultEmotion, char.instance.emotionOverride, char.card.name),
        h3ActorState(label, char.card.defaultAppearance, char.instance.appearanceOverride, char.card.name),
      ].filter(Boolean);
      characterLines.push(...states);
    }

    const charStyle = h3PromptText(char.card.characterStyle);
    if (charStyle) {
      if (chinese) {
        const rule =
          char.card.stylePriority === "character"
            ? "人物专属风格优先于冲突的全局风格"
            : "全局风格优先，仅在兼容处使用人物专属风格";
        characterLines.push(h3Sentence(`对于${label}，${rule}：${h3CardDescription(charStyle, char.card.name)}`));
      } else {
        const rule =
          char.card.stylePriority === "character"
            ? "prioritize this character-specific style over conflicting global style"
            : "the global style takes priority; use this character style only where compatible";
        characterLines.push(h3Sentence(`For ${label}, ${rule}: ${h3CardDescription(charStyle, char.card.name)}`));
      }
    }
  }

  if (settings.promptFormat === "Ref") {
    if (styleSubject !== null) {
      const picNum = registerPicture(project.style.referenceAssetId, "style", project.style.referenceUsage);
      definitions.set(
        styleSubject,
        chinese
          ? `<Subject ${styleSubject}>是从<Picture ${picNum}>提取的视觉风格。`
          : `<Subject ${styleSubject}> is the visual style derived from <Picture ${picNum}>.`,
      );
      retentions.set(styleSubject, [
        "partially_preserved",
        h3ReferenceText(project.style.referenceUsage, chinese) ||
          (chinese ? "仅使用已定义的视觉风格。" : "Use only the defined visual style."),
      ]);
    }
    if (envSubject !== null) {
      const picNum = registerPicture(
        project.environment.referenceAssetId,
        `environment:${project.environment.card.name || "location"}`,
        project.environment.card.referenceUsage,
      );
      definitions.set(
        envSubject,
        chinese
          ? `<Subject ${envSubject}>是从<Picture ${picNum}>提取的${project.environment.card.name}环境。`
          : `<Subject ${envSubject}> is the ${project.environment.card.name} environment derived from <Picture ${picNum}>.`,
      );
      retentions.set(envSubject, [
        "partially_preserved",
        h3ReferenceText(project.environment.card.preservation, chinese) ||
          (chinese ? "保留已定义的环境外观与空间布局。" : "Preserve the defined environment appearance and spatial layout."),
      ]);
    }
    if (imageRefs.length === 0) {
      warnings.push(
        "Ref2VA mode normally expects at least one character, style, or environment reference image; compiling draft without <Picture> bindings.",
      );
    }
  } else {
    if (firstFrameAsset) {
      imageRefs.push({
        slotType: "first_frame",
        slotIndex: 1,
        label: "<Picture 1>",
        assetId: firstFrameAsset.id,
        assetPath: firstFrameAsset.path,
        role: "first_frame",
        usage: "Opening anchor frame",
      });
    }
    if (lastFrameAsset) {
      const slot = firstFrameAsset ? 2 : 1;
      imageRefs.push({
        slotType: "last_frame",
        slotIndex: slot,
        label: `<Picture ${slot}>`,
        assetId: lastFrameAsset.id,
        assetPath: lastFrameAsset.path,
        role: "last_frame",
        usage: "Closing anchor frame",
      });
    }
  }

  const semanticMedia = buildSemanticMediaReferences(
    project,
    assetMap,
    actorTokenByCharId,
    nextSubject,
    timelineOffset,
    chinese,
  );
  warnings.push(...semanticMedia.warnings);

  const styleParts = [
    project.style.style,
    project.style.rendering,
    project.style.colorPalette,
    project.style.texture,
  ]
    .map((v) => h3Sentence(h3PromptText(v)))
    .filter(Boolean);
  if (styleSubject !== null) {
    const usage = h3ReferenceText(project.style.referenceUsage, chinese);
    styleParts.push(
      h3Sentence(
        chinese
          ? `使用<Subject ${styleSubject}>作为全局视觉参考。${usage}`
          : `Use <Subject ${styleSubject}> as the global visual reference. ${project.style.referenceUsage}`,
      ),
    );
  }

  const envParts = [
    h3Resolved(h3PromptText(project.environment.card.location), h3PromptText(project.environment.instance.locationOverride)),
    h3Sentence(
      h3PromptText(project.environment.instance.timeWeatherOverride) ||
        h3PromptText(project.environment.card.defaultTimeWeather),
    ),
    h3Resolved(
      h3PromptText(project.environment.card.defaultBackground),
      h3PromptText(project.environment.instance.backgroundOverride),
    ),
    h3Sentence(
      h3PromptText(project.environment.instance.atmosphereOverride) ||
        h3PromptText(project.environment.card.defaultAtmosphere),
    ),
  ].filter(Boolean);

  if (envSubject !== null) {
    const usage = h3ReferenceText(project.environment.card.referenceUsage, chinese);
    envParts.unshift(
      h3Sentence(
        chinese
          ? `使用<Subject ${envSubject}>作为环境参考。${usage}`
          : `Use <Subject ${envSubject}> as the environment reference. ${project.environment.card.referenceUsage}`,
      ),
    );
  }

  interface RenderedEvent {
    start: number;
    end: number;
    trackIdx: number;
    clipIdx: number;
    track: TimelineTrack;
    rendered: string;
  }

  const openingEvents: RenderedEvent[] = [];
  const timedEvents: RenderedEvent[] = [];
  const soundscape: string[] = [];
  const music: string[] = [];

  project.tracks.forEach((track, trackIdx) => {
    track.clips.forEach((clip, clipIdx) => {
      const motionText = semanticMedia.clipInstructions.get(clip.id) ?? "";
      if (clip.kind === "audio" && (h3PromptText(clip.content) || motionText)) {
        const coversShot = clip.startTime <= 1e-6 && clip.endTime >= project.project.durationSeconds - 1e-6;
        const audioText = [
          h3Sentence(h3PromptText(clip.content)),
          h3Sentence(h3PromptText(clip.quality)),
          motionText,
        ]
          .filter(Boolean)
          .join(" ");
        if (clip.audioType === "music") {
          music.push(
            coversShot
              ? audioText
              : chinese
                ? `从${h3Time(clip.startTime + timelineOffset)}秒到${h3Time(clip.endTime + timelineOffset)}秒，${audioText}`
                : `From ${h3Time(clip.startTime + timelineOffset)} to ${h3Time(clip.endTime + timelineOffset)} seconds, ${audioText}`,
          );
          return;
        }
        if (coversShot) {
          soundscape.push(audioText);
          return;
        }
      }

      let rendered =
        motionText && track.type === "actor" && clip.kind === "body"
          ? ""
          : renderClipText(
              track,
              clip,
              actorNameByCharId,
              actorTokenByCharId,
              subjectLabelByCharId,
              speakerIds,
              actualDuration,
              timelineOffset,
              chinese,
            );
      if (motionText) {
        rendered = [rendered, motionText].filter(Boolean).join(" ");
      }
      const event: RenderedEvent = {
        start: clip.startTime + timelineOffset,
        end: clip.endTime + timelineOffset,
        trackIdx,
        clipIdx,
        track,
        rendered,
      };
      if (
        timelineOffset <= 1e-6 &&
        track.type !== "actor" &&
        clip.startTime <= 1e-6 &&
        clip.endTime >= project.project.durationSeconds - 1e-6
      ) {
        openingEvents.push(event);
      } else {
        timedEvents.push(event);
      }
    });
  });

  const openingPriority: Record<string, number> = { camera: 0, environment: 1, lighting: 2, audio: 3 };
  openingEvents.sort(
    (a, b) =>
      (openingPriority[a.track.type] ?? 4) - (openingPriority[b.track.type] ?? 4) ||
      a.trackIdx - b.trackIdx ||
      a.clipIdx - b.clipIdx,
  );
  const ownerPriority: Record<string, number> = { camera: 0, environment: 1, lighting: 2, actor: 3, audio: 4 };
  timedEvents.sort(
    (a, b) =>
      a.start - b.start ||
      (ownerPriority[a.track.type] ?? 5) - (ownerPriority[b.track.type] ?? 5) ||
      a.trackIdx - b.trackIdx ||
      a.clipIdx - b.clipIdx,
  );

  const timelineLines: string[] = [];
  const actorEndTimes = new Map<string, number>();
  for (const ev of timedEvents) {
    if (!h3Text(ev.rendered)) continue;
    let line = ev.rendered;
    if (ev.track.type === "actor" && ev.track.ownerId && actorEndTimes.has(ev.track.ownerId)) {
      const prevEnd = actorEndTimes.get(ev.track.ownerId)!;
      if (chinese) {
        line = (ev.start >= prevEnd - 1e-6 ? "然后，" : "与此同时，") + line;
      } else {
        line = (ev.start >= prevEnd - 1e-6 ? "Then, " : "Meanwhile, ") + h3LowerFirst(line);
      }
    }
    if (ev.track.type === "actor" && ev.track.ownerId) {
      actorEndTimes.set(ev.track.ownerId, Math.max(ev.end, actorEndTimes.get(ev.track.ownerId) ?? ev.end));
    }
    timelineLines.push(line);
  }

  const frameAnchors: string[] = [];
  if (continuation && lockedPrefixFrames > 0) {
    const lockDur = h3Time(lockedPrefixFrames / H3_FPS);
    frameAnchors.push(
      chinese
        ? `前${lockDur}秒（${lockedPrefixFrames}帧）为上一段强锁定延续区，保持与上一片段尾部的空间、人物与音频连贯，随后紧接展开当前动作。`
        : `The opening ${lockDur} seconds (${lockedPrefixFrames} frames) form the strong-locked continuation prefix from the prior segment, preserving spatial, identity, and acoustic continuity before immediately transitioning into the new action.`,
    );
  }
  if (mode === "I2VA") {
    frameAnchors.push(
      chinese
        ? "镜头从<Picture 1>开始，保留其中的主体、构图、灯光与空间关系。"
        : "The shot begins from <Picture 1>, preserving its subjects, composition, lighting, and spatial relationships.",
    );
  } else if (mode === "FL2VA") {
    frameAnchors.push(
      ...(chinese
        ? [
            "镜头从<Picture 1>开始，保留其起始构图与可见状态。",
            "动作与镜头路径逐渐过渡到<Picture 2>所示的精确最终构图。",
          ]
        : [
            "The shot begins from Picture 1, preserving its opening composition and visible state.",
            "The action and camera path progressively converge to Picture 2 as the exact final composition.",
          ]),
    );
  } else if (mode === "L2VA") {
    frameAnchors.push(
      chinese
        ? "动作与镜头路径逐渐过渡到<Picture 1>所示的精确最终构图。"
        : "The action and camera path progressively converge to <Picture 1> as the exact final composition.",
    );
  }

  const bodyParts = [
    ...frameAnchors,
    ...openingEvents.map((e) => e.rendered),
    ...envParts,
    ...characterLines,
    ...(additionalInstructions ? [h3Sentence(additionalInstructions)] : []),
    ...timelineLines,
  ].filter((part) => Boolean(h3Text(part)));

  const shotBody = bodyParts.join(" ");
  const detailed =
    settings.promptFormat === "Ref"
      ? [styleParts.join(" "), `[Shot 1] ${shotBody}`.trimEnd()].filter(Boolean).join("\n")
      : ["[Shot 1]", ...styleParts, shotBody].filter(Boolean).join(" ");

  const soundscapeText = soundscape.join(" ") || "N/A";
  const musicText = music.join(" ") || "N/A";

  let resultBlocks: string[];
  if (settings.promptFormat === "Ref") {
    const numbers = [...definitions.keys()].sort((a, b) => a - b);
    const subjects = numbers.map((n) => `<Subject ${n}>`);
    const subjectText = chinese
      ? subjects.join("、")
      : subjects.length <= 1
        ? subjects[0] ?? ""
        : subjects.length === 2
          ? `${subjects[0]} and ${subjects[1]}`
          : `${subjects.slice(0, -1).join(", ")}, and ${subjects[subjects.length - 1]}`;

    let definitionsText = numbers.map((n) => definitions.get(n)!).join("\n");
    let retentionsText = numbers
      .map((n) => {
        const [level, desc] = retentions.get(n)!;
        return chinese
          ? `<Subject ${n}>（出现在[Shot 1]）：${level} - ${desc || "仅保留已定义的参考作用。"}`
          : `<Subject ${n}> (appears in [Shot 1]): ${level} - ${desc || "Preserve only the defined reference role."}`;
      })
      .join("\n");

    if (semanticMedia.motionDefinitions) {
      definitionsText = [definitionsText, semanticMedia.motionDefinitions].filter(Boolean).join("\n");
    }
    if (semanticMedia.motionRetentions) {
      retentionsText = [retentionsText, semanticMedia.motionRetentions].filter(Boolean).join("\n");
    }

    const taskTypes: string[] = [];
    if (continuation) taskTypes.push(chinese ? "视频续写" : "video continuation");
    taskTypes.push(chinese ? "参考生成" : "reference generation");
    if (semanticMedia.motionDefinitions.includes("<Audio ")) {
      taskTypes.push(chinese ? "音频参考" : "audio reference");
    }
    const summaryTag = `[${taskTypes.join(" + ")}]`;

    let primary: { track: TimelineTrack; clip: TimelineClip } | null = null;
    for (const track of project.tracks) {
      if (track.type !== "actor") continue;
      for (const clip of track.clips) {
        if (clip.kind === "body" && h3PromptText(clip.content) && !semanticMedia.clipInstructions.has(clip.id)) {
          primary = { track, clip };
          break;
        }
      }
      if (primary) break;
    }
    if (!primary) {
      for (const track of project.tracks) {
        if (track.type !== "actor") continue;
        for (const clip of track.clips) {
          if (h3PromptText(clip.content) && !semanticMedia.clipInstructions.has(clip.id)) {
            primary = { track, clip };
            break;
          }
        }
        if (primary) break;
      }
    }

    let summary = semanticMedia.motionDefinitions.includes("<Video ")
      ? chinese
        ? `${summaryTag} 目标视频是一个连续单镜头。`
        : `${summaryTag} The target video is a continuous single shot.`
      : chinese
        ? `${summaryTag} 目标视频是一个时长${h3Time(actualDuration)}秒的连续单镜头。`
        : `${summaryTag} The target video is a ${h3Time(actualDuration)}-second continuous single shot.`;

    if (primary && primary.track.ownerId) {
      const token = actorTokenByCharId.get(primary.track.ownerId) ?? "{actor_1}";
      const charName = actorNameByCharId.get(primary.track.ownerId) ?? "";
      const clause = h3SummaryClause(primary.clip.content);
      const action = h3StartsWithActor(clause, token, charName)
        ? clause
        : chinese
          ? `${token}${clause}`
          : `${token} ${h3LowerFirst(clause)}`;
      summary += chinese ? `主要可见动作：${action}。` : ` Main visible action: ${action}.`;
    }
    if (subjectText) {
      summary += chinese
        ? `使用${subjectText}作为参考内容。`
        : ` It uses ${subjectText} as the referenced content.`;
    }
    if (semanticMedia.motionSummary) {
      summary += ` ${semanticMedia.motionSummary}`;
    }

    resultBlocks = [
      `subject_definitions:\n${definitionsText || "N/A"}`,
      `summary:\n${summary}`,
      `retention_analysis:\n${retentionsText || "N/A"}`,
      `detailed_description:\n${detailed}`,
      `overall_soundscape:\n${soundscapeText}`,
      `non_diegetic_music:\n${musicText}`,
    ];
  } else {
    let instruction = "";
    if (mode === "I2VA") {
      instruction = chinese
        ? "对于目标视频，在0.00秒处完整参考来自[Shot 1]的<Picture 1>。"
        : "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.";
    } else if (mode === "FL2VA") {
      instruction = chinese
        ? `参考图片与目标视频的对齐方式——来自[Shot 1]的<Picture 1>对应目标视频0.00秒；来自[Shot 1]的<Picture 2>对应目标视频${actualDuration.toFixed(2)}秒。`
        : `How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the ${actualDuration.toFixed(2)}-second mark of the target video.`;
    } else if (mode === "L2VA") {
      instruction = chinese
        ? `参考图片与目标视频的对齐方式——来自[Shot 1]的<Picture 1>对应目标视频${actualDuration.toFixed(2)}秒。`
        : `How the reference pictures align with the target video — <Picture 1> (from [Shot 1]) aligns with the ${actualDuration.toFixed(2)}-second mark of the target video.`;
    }
    resultBlocks = [
      ...(instruction ? [instruction] : []),
      `integrated_multimodal_description: ${detailed}`,
      `overall_soundscape: ${soundscapeText}`,
      `non_diegetic_music: ${musicText}`,
    ];
  }

  const prompt = h3BindActorTokens(resultBlocks.join("\n\n"), actorLabels);
  return {
    prompt,
    mode,
    width,
    height,
    length,
    references: [...imageRefs, ...semanticMedia.videoRefs, ...semanticMedia.audioRefs],
    warnings,
  };
}

export function compileMiniMaxH3Project(
  rawProject: ProjectIR,
  rawSettings?: Record<string, unknown>,
): CompiledProjectResult {
  assertValidProjectIR(rawProject);
  const settings = resolveH3Settings({
    ...(rawProject.targetSettings[H3_TARGET_ID] ?? {}),
    ...(rawSettings ?? {}),
  });
  const aligned = h3FrameAlignedProject(rawProject);
  const ranges = h3SegmentRanges(aligned);
  const assetMap = new Map(aligned.assets.map((a) => [a.id, a]));
  const overrides = rawProject.promptOverrides[H3_TARGET_ID] ?? {};
  const [width, height] = h3VideoSize(settings.megapixels, aligned.project.aspectRatio);

  const segments: CompiledSegment[] = [];
  const globalWarnings: string[] = [];

  for (let index = 0; index < ranges.length; index += 1) {
    const [start, end] = ranges[index];
    const availablePrevFrames = index > 0 ? Math.max(1, h3FrameIndex(ranges[index - 1][1]) - h3FrameIndex(ranges[index - 1][0])) : 0;
    const contextMode = h3SegmentContextMode(aligned, index, ranges);
    const plan = h3SegmentFramePlan(
      index,
      start,
      end,
      settings.continuitySeconds,
      availablePrevFrames,
      contextMode,
    );
    const segmentProject = h3SliceProjectForSegment(aligned, start, end);
    const continuation = contextMode === "full" && plan.lockedFrames > 0;
    const persistent = continuation ? h3PersistentState(aligned, start) : "";
    const extraNote = [persistent, settings.additionalInstructions].filter(Boolean).join(" ");

    const compiled = compileSingleH3Segment({
      project: segmentProject,
      settings,
      additionalInstructions: extraNote,
      suppressInitialState: continuation,
      generationDuration: plan.generationFrames / H3_FPS,
      timelineOffset: plan.lockedFrames / H3_FPS,
      continuation,
      lockedPrefixFrames: plan.lockedFrames,
    });

    const cachedClip = aligned.tracks
      .filter((t) => t.type === "actor")
      .flatMap((t) => t.clips)
      .find(
        (clip) =>
          clip.cachedResult &&
          h3FrameIndex(clip.endTime) > plan.startFrame &&
          h3FrameIndex(clip.startTime) < plan.endFrame,
      );
    const cachedAsset = cachedClip?.cachedResult ? assetMap.get(cachedClip.cachedResult.assetId) : undefined;

    const overrideEntry = overrides[index];
    const hasOverride = Boolean(overrideEntry?.prompt?.trim());
    const effectivePrompt = hasOverride ? overrideEntry!.prompt.trim() : compiled.prompt;
    const segmentWarnings = [...compiled.warnings];
    if (hasOverride && settings.promptFormat === "Ref") {
      const check = validateH3PromptOverride(compiled.prompt, effectivePrompt);
      if (!check.valid) {
        segmentWarnings.push(...check.errors.map((e) => `Override warning: ${e}`));
      }
    }

    segments.push({
      plan,
      mode: compiled.mode,
      width: compiled.width,
      height: compiled.height,
      fps: H3_FPS,
      nativePrompt: compiled.prompt,
      effectivePrompt,
      hasOverride,
      overrideSource: hasOverride ? overrideEntry?.source ?? "manual" : undefined,
      references: compiled.references,
      cachedResult:
        cachedClip?.cachedResult && cachedAsset
          ? {
              assetId: cachedAsset.id,
              assetPath: cachedAsset.path,
              version: cachedClip.cachedResult.version,
            }
          : null,
      warnings: segmentWarnings,
      metadata: {
        mediaLabels: extractH3MediaLabels(compiled.prompt),
      },
    });
  }

  const sourceFingerprint = {
    mode: segments[0]?.mode ?? (settings.promptFormat === "Ref" ? "Ref2VA" : "T2VA"),
    fps: H3_FPS,
    megapixels: settings.megapixels,
    aspectRatio: aligned.project.aspectRatio,
    seed: settings.seed,
    scheduler: settings.scheduler,
    steps: settings.steps,
    denoise: settings.denoise,
    refImageSize: settings.refImageSize,
    continuitySeconds: settings.continuitySeconds,
    emptySections: settings.emptySections,
    segments: segments.map((seg) => ({
      segmentIndex: seg.plan.segmentIndex,
      startFrame: seg.plan.startFrame,
      endFrame: seg.plan.endFrame,
      visibleFrames: seg.plan.requestedFrames,
      generationFrames: seg.plan.generationFrames,
      lockedFrames: seg.plan.lockedFrames,
      trailingFrames: seg.plan.trailingFrames,
      contextMode: seg.plan.contextMode,
      nativePrompt: seg.nativePrompt,
      references: seg.references.map((r) => ({
        slotType: r.slotType,
        slotIndex: r.slotIndex,
        assetPath: r.assetPath,
        role: r.role,
      })),
    })),
  };

  const sourceHash = sha256Hex(stableJsonStringify(sourceFingerprint));
  const combinedPreviewText = segments
    .map((seg) => {
      const refLines =
        seg.references.length > 0
          ? seg.references.map((r) => `${r.label} = [${r.role}] ${r.assetPath}`)
          : ["References: none"];
      const header = [
        `========== Segment ${seg.plan.segmentIndex + 1}/${segments.length} (${seg.mode}) ==========`,
        `Timeline: ${h3Time(seg.plan.startSeconds)}-${h3Time(seg.plan.endSeconds)}s | Visible: ${seg.plan.requestedFrames}f | Locked: ${seg.plan.lockedFrames}f | Model Gen: ${seg.plan.generationFrames}f (trailing ${seg.plan.trailingFrames}f) | ${seg.width}x${seg.height}@${seg.fps}fps`,
        ...refLines,
        "",
        seg.effectivePrompt,
      ];
      return header.join("\n");
    })
    .join("\n\n");

  const totalVisibleFrames = segments.reduce((sum, s) => sum + s.plan.requestedFrames, 0);

  return {
    targetId: H3_TARGET_ID,
    targetName: "MiniMax H3",
    sourceHash,
    fps: H3_FPS,
    width,
    height,
    mode: segments[0]?.mode ?? "Ref2VA",
    totalDurationSeconds: aligned.project.durationSeconds,
    totalVisibleFrames,
    segments,
    combinedPreviewText,
    warnings: globalWarnings,
    targetMetadata: {
      settings,
      reviewSchema: "minimax-h3-prompt-assembly-v1",
      requiredSections: [...H3_REVIEW_SECTIONS],
    },
  };
}

export function exportMiniMaxH3Bundle(
  project: ProjectIR,
  compiled: CompiledProjectResult,
  rawSettings?: Record<string, unknown>,
): CompiledJobBundle {
  const settings = resolveH3Settings({
    ...(project.targetSettings[H3_TARGET_ID] ?? {}),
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
      cachedResult: seg.cachedResult ?? null,
    })),
    runnerHints: {
      comfyui: {
        compatibleExtension: "ComfyUI-Minimax-H3-Prompt-Builder",
        megapixels: settings.megapixels,
        aspect_ratio: project.project.aspectRatio,
        seed: settings.seed,
        scheduler: settings.scheduler,
        steps: settings.steps,
        denoise: settings.denoise,
        ref_image_size: settings.refImageSize,
        continuity_seconds: settings.continuitySeconds,
        empty_sections: settings.emptySections,
        prompt_format: settings.promptFormat,
        source_hash: compiled.sourceHash,
      },
    },
  };
}
