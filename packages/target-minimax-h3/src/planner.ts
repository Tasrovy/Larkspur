import type { ContinuityMode, ProjectIR, SegmentPlan, TimelineClip, TimelineTrack } from "@larkspur/ir";
import { H3_FPS, H3_LATENT_CONTEXT_WINDOWS } from "./capabilities.js";
import { h3ClipHasContent, h3FrameIndex, h3FrameTime, h3PromptText, h3Sentence, h3VideoLength } from "./utils.js";

export function h3FrameAlignedProject(project: ProjectIR): ProjectIR {
  const durationFrames = Math.max(1, h3FrameIndex(project.project.durationSeconds));
  const tracks: TimelineTrack[] = project.tracks.map((track, trackIndex) => {
    const clips: TimelineClip[] = [];
    for (const [clipIndex, clip] of track.clips.entries()) {
      if (!h3ClipHasContent(clip)) continue;
      const startFrame = Math.min(durationFrames, Math.max(0, h3FrameIndex(clip.startTime)));
      const endFrame = Math.min(durationFrames, Math.max(0, h3FrameIndex(clip.endTime)));
      if (endFrame <= startFrame) {
        throw new Error(
          `${track.type} track ${trackIndex + 1} clip ${clipIndex + 1} has fewer than 1 frame at ${H3_FPS} FPS`,
        );
      }
      clips.push({
        ...clip,
        startTime: h3FrameTime(startFrame),
        endTime: h3FrameTime(endFrame),
      });
    }
    return { ...track, clips };
  });
  return {
    ...project,
    project: {
      ...project.project,
      durationSeconds: h3FrameTime(durationFrames),
    },
    tracks,
  };
}

export function h3SegmentDrivers(project: ProjectIR): TimelineClip[] {
  const actorClips = project.tracks.filter((t) => t.type === "actor").flatMap((t) => t.clips);
  const bodyClips = actorClips.filter((c) => c.kind === "body");
  return bodyClips.length > 0 ? bodyClips : actorClips;
}

export function h3SegmentRanges(project: ProjectIR): Array<[number, number]> {
  const drivers = h3SegmentDrivers(project);
  const durationFrames = Math.max(1, h3FrameIndex(project.project.durationSeconds));
  const boundaries = new Set<number>([0, durationFrames]);
  for (const clip of drivers) {
    const startFrame = h3FrameIndex(clip.startTime);
    const endFrame = h3FrameIndex(clip.endTime);
    if (startFrame > 0 && startFrame < durationFrames) boundaries.add(startFrame);
    if (endFrame > 0 && endFrame < durationFrames) boundaries.add(endFrame);
  }
  const points = [...boundaries].sort((a, b) => a - b);
  const ranges: Array<[number, number]> = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    ranges.push([h3FrameTime(points[i]), h3FrameTime(points[i + 1])]);
  }
  return ranges;
}

export function h3SegmentContextMode(
  project: ProjectIR,
  segmentIndex: number,
  ranges?: Array<[number, number]>,
): ContinuityMode {
  if (segmentIndex <= 0) return "off";
  const segRanges = ranges ?? h3SegmentRanges(project);
  const start = segRanges[segmentIndex][0];
  const startFrame = h3FrameIndex(start);
  const starting = h3SegmentDrivers(project).filter((clip) => h3FrameIndex(clip.startTime) === startFrame);
  if (starting.length === 0) return "full";
  const choices = new Set<ContinuityMode>(starting.map((clip) => clip.continuityMode ?? "full"));
  if (choices.size > 1) {
    throw new Error(`Action clips starting at ${start}s declare conflicting segment continuity modes`);
  }
  return [...choices][0];
}

export function h3SegmentFramePlan(
  segmentIndex: number,
  startSeconds: number,
  endSeconds: number,
  continuitySeconds: number,
  availablePreviousFrames: number,
  contextMode: ContinuityMode,
): SegmentPlan {
  const startFrame = h3FrameIndex(startSeconds);
  const endFrame = h3FrameIndex(endSeconds);
  const requestedFrames = Math.max(1, endFrame - startFrame);
  const effectiveContinuity = contextMode === "off" ? 0 : continuitySeconds;
  const wanted = Math.min(Math.max(0, Math.round(effectiveContinuity * H3_FPS)), Math.max(0, availablePreviousFrames));
  const candidates = H3_LATENT_CONTEXT_WINDOWS.filter((w) => w <= wanted);
  const lockedFrames = candidates.length > 0 ? candidates[candidates.length - 1] : 0;
  const generationFrames = h3VideoLength((requestedFrames + lockedFrames) / H3_FPS);
  const trailingFrames = generationFrames - lockedFrames - requestedFrames;

  return {
    segmentIndex,
    startSeconds,
    endSeconds,
    startFrame,
    endFrame,
    requestedFrames,
    lockedFrames,
    generationFrames,
    trailingFrames,
    visibleDurationSeconds: requestedFrames / H3_FPS,
    generationDurationSeconds: generationFrames / H3_FPS,
    contextMode,
  };
}

export function h3SliceProjectForSegment(project: ProjectIR, start: number, end: number): ProjectIR {
  const startAligned = h3FrameTime(h3FrameIndex(start));
  const endAligned = h3FrameTime(h3FrameIndex(end));
  const tracks: TimelineTrack[] = [];
  for (const track of project.tracks) {
    const clips: TimelineClip[] = [];
    for (const clip of track.clips) {
      if (clip.endTime <= startAligned + 1e-6 || clip.startTime >= endAligned - 1e-6) continue;
      clips.push({
        ...clip,
        startTime: Math.max(clip.startTime, startAligned) - startAligned,
        endTime: Math.min(clip.endTime, endAligned) - startAligned,
      });
    }
    if (clips.length > 0) {
      tracks.push({ ...track, clips });
    }
  }
  return {
    ...project,
    project: {
      ...project.project,
      durationSeconds: endAligned - startAligned,
    },
    tracks,
  };
}

export function h3PersistentState(project: ProjectIR, startSeconds: number): string {
  if (startSeconds <= 1e-6) return "";
  const chinese = project.project.promptLanguage === "zh";
  const actorMacroByCharId = new Map(project.characters.map((c) => [c.id, `{${c.actorId}}`]));
  const states: string[] = [];

  for (const track of project.tracks) {
    if (track.type === "audio") continue;
    const completed = track.clips.filter(
      (clip) =>
        clip.endTime <= startSeconds + 1e-6 &&
        Boolean(h3PromptText(clip.result)) &&
        !(track.type === "actor" && clip.kind === "body" && clip.reference?.role === "motion"),
    );
    if (completed.length === 0) continue;
    const latest = completed.reduce((best, item) => (item.endTime >= best.endTime ? item : best));
    const nonActorLabelsZh: Record<string, string> = {
      environment: "环境",
      camera: "镜头",
      lighting: "灯光",
    };
    const nonActorLabelsEn: Record<string, string> = {
      environment: "The environment",
      camera: "The camera",
      lighting: "The lighting",
    };
    const owner =
      track.type === "actor" && track.ownerId
        ? actorMacroByCharId.get(track.ownerId) ?? (chinese ? "角色" : "The actor")
        : chinese
          ? (nonActorLabelsZh[track.type] ?? "场景")
          : (nonActorLabelsEn[track.type] ?? "The scene");
    const result = h3PromptText(latest.result);
    states.push(
      h3Sentence(
        chinese
          ? `本片段开始时，${owner}保持此前建立的状态：${result}`
          : `At the beginning of this segment, ${owner} remains in this established state: ${result}`,
      ),
    );
  }
  return states.join(" ");
}
