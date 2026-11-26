import {
  createCharacter,
  createClip,
  createEmptyProject,
  createId,
  type CharacterEntry,
  type ProjectIR,
  type TimelineClip,
} from "@larkspur/ir";

export interface SubtitleCue {
  startTime: number;
  endTime: number;
  speaker?: string;
  text: string;
}

function parseTimestamp(raw: string): number {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(cleaned) || 0;
}

function formatTimestamp(seconds: number, decimalSep: "," | "."): string {
  const clamped = Math.max(0, seconds);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hrs = Math.floor(totalMin / 60);
  return `${String(hrs).padStart(2, "0")}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}${decimalSep}${String(ms).padStart(3, "0")}`;
}

export function parseSubtitles(content: string): SubtitleCue[] {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].startsWith("WEBVTT") || lines[0].startsWith("NOTE")) continue;

    const timeLineIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeLineIndex < 0) continue;

    const timeLine = lines[timeLineIndex];
    const [rawStart, rawEndPart] = timeLine.split("-->");
    const rawEnd = rawEndPart.trim().split(/\s+/)[0];
    const startTime = Number(parseTimestamp(rawStart).toFixed(3));
    const endTime = Number(parseTimestamp(rawEnd).toFixed(3));
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) continue;

    let text = lines
      .slice(timeLineIndex + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (!text) continue;

    let speaker: string | undefined;
    const speakerMatch = text.match(/^([A-Za-z\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5 ]{0,24})[:：]\s*(.+)$/);
    if (speakerMatch) {
      speaker = speakerMatch[1].trim();
      text = speakerMatch[2].trim();
    }

    cues.push({ startTime, endTime, speaker, text });
  }

  return cues.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
}

function collectSpeechCues(project: ProjectIR): SubtitleCue[] {
  const charById = new Map(project.characters.map((c) => [c.id, c]));
  const cues: SubtitleCue[] = [];
  for (const track of project.tracks) {
    if (track.type !== "actor" || !track.ownerId) continue;
    const char = charById.get(track.ownerId);
    const speaker = char?.card.name || char?.actorId;
    for (const clip of track.clips) {
      if (clip.kind !== "speech" || !clip.content.trim()) continue;
      cues.push({
        startTime: clip.startTime,
        endTime: clip.endTime,
        speaker,
        text: clip.content.trim(),
      });
    }
  }
  return cues.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
}

export function exportProjectSrt(project: ProjectIR, includeSpeakerPrefix = true): string {
  const cues = collectSpeechCues(project);
  return cues
    .map((cue, idx) => {
      const line = includeSpeakerPrefix && cue.speaker ? `${cue.speaker}: ${cue.text}` : cue.text;
      return `${idx + 1}\n${formatTimestamp(cue.startTime, ",")} --> ${formatTimestamp(cue.endTime, ",")}\n${line}`;
    })
    .join("\n\n");
}

export function exportProjectVtt(project: ProjectIR, includeSpeakerPrefix = true): string {
  const cues = collectSpeechCues(project);
  const body = cues
    .map((cue) => {
      const line = includeSpeakerPrefix && cue.speaker ? `<v ${cue.speaker}>${cue.text}` : cue.text;
      return `${formatTimestamp(cue.startTime, ".")} --> ${formatTimestamp(cue.endTime, ".")}\n${line}`;
    })
    .join("\n\n");
  return body ? `WEBVTT\n\n${body}\n` : "WEBVTT\n";
}

function detectCueLanguage(text: string, fallback: string): string {
  return /[\u4e00-\u9fa5]/.test(text) ? "Chinese" : fallback;
}

/**
 * Merges parsed SRT/VTT cues into an existing ProjectIR (matching speaker names to existing characters or creating new ones).
 */
export function importSubtitlesIntoProject(
  baseProject: ProjectIR,
  subtitleText: string,
  options?: { replaceExistingSpeech?: boolean },
): { project: ProjectIR; importedCount: number } {
  const cues = parseSubtitles(subtitleText);
  if (cues.length === 0) {
    throw new Error("No valid subtitle cues found in SRT/VTT content");
  }

  const draft = structuredClone(baseProject);
  if (options?.replaceExistingSpeech) {
    for (const track of draft.tracks) {
      if (track.type === "actor") {
        track.clips = track.clips.filter((c) => c.kind !== "speech");
      }
    }
  }

  const findOrCreateActor = (speakerName?: string): CharacterEntry => {
    if (!speakerName) return draft.characters[0];
    const lower = speakerName.toLowerCase();
    const existing = draft.characters.find(
      (c) => c.card.name.toLowerCase() === lower || c.actorId.toLowerCase() === lower,
    );
    if (existing) return existing;

    const used = new Set(
      draft.characters.map((c) => Number(c.actorId.replace("actor_", ""))).filter(Number.isFinite),
    );
    let nextNum = 1;
    while (used.has(nextNum)) nextNum += 1;
    const created = createCharacter(nextNum, {
      id: createId("char"),
      actorId: `actor_${nextNum}`,
      card: {
        name: speakerName,
        description: "",
        preservation: "Preserve identity and fixed appearance throughout the video.",
        defaultPosition: "",
        defaultPose: "",
        defaultEmotion: "",
        defaultAppearance: "",
        characterStyle: "",
        stylePriority: "global",
        referenceUsage: "Preserve identity and fixed appearance throughout the video.",
      },
    });
    draft.characters.push(created);
    const insertIdx = draft.tracks.filter((t) => t.type === "actor").length;
    draft.tracks.splice(insertIdx, 0, {
      id: `track_${created.id}`,
      name: `${created.card.name} (${created.actorId})`,
      type: "actor",
      ownerId: created.id,
      clips: [],
    });
    return created;
  };

  let maxEnd = draft.project.durationSeconds;
  const fallbackLang = draft.project.promptLanguage === "zh" ? "Chinese" : "English";

  for (const cue of cues) {
    const actor = findOrCreateActor(cue.speaker);
    let track = draft.tracks.find((t) => t.type === "actor" && t.ownerId === actor.id);
    if (!track) {
      track = {
        id: `track_${actor.id}`,
        name: `${actor.card.name} (${actor.actorId})`,
        type: "actor",
        ownerId: actor.id,
        clips: [],
      };
      draft.tracks.unshift(track);
    }

    // Prevent slight overlap with previous speech clip on the same actor
    const existingSpeech = track.clips.filter((c) => c.kind === "speech");
    let startTime = cue.startTime;
    const endTime = cue.endTime;
    for (const prev of existingSpeech) {
      if (startTime < prev.endTime && endTime > prev.startTime) {
        startTime = Number(prev.endTime.toFixed(3));
      }
    }
    if (endTime <= startTime + 0.02) continue;

    const clip: TimelineClip = createClip("speech", startTime, endTime, {
      content: cue.text,
      speech: {
        language: detectCueLanguage(cue.text, fallbackLang),
        variant: "",
        accent: "",
        pronunciation: "",
        delivery: "",
        speechType: "on-screen",
      },
    });
    track.clips.push(clip);
    if (endTime > maxEnd) maxEnd = endTime;
  }

  draft.project.durationSeconds = Number(Math.min(600, Math.max(0.5, maxEnd)).toFixed(2));
  return { project: draft, importedCount: cues.length };
}

export function importSubtitlesAsProject(subtitleText: string, projectName = "Imported Subtitles"): ProjectIR {
  const cues = parseSubtitles(subtitleText);
  if (cues.length === 0) {
    throw new Error("No valid subtitle cues found in SRT/VTT content");
  }
  const base = createEmptyProject(projectName);
  const firstSpeaker = cues.find((c) => c.speaker)?.speaker;
  if (firstSpeaker) {
    base.characters[0].card.name = firstSpeaker;
    const firstTrack = base.tracks.find((t) => t.type === "actor" && t.ownerId === base.characters[0].id);
    if (firstTrack) firstTrack.name = `${firstSpeaker} (actor_1)`;
  }
  return importSubtitlesIntoProject(base, subtitleText, { replaceExistingSpeech: true }).project;
}
