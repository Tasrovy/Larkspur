import {
  createClip,
  createEmptyProject,
  type CompiledProjectResult,
  type ProjectIR,
} from "@larkspur/ir";

function secondsToSmpte(seconds: number, fps: number): string {
  const totalFrames = Math.max(0, Math.round(seconds * fps));
  const ff = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}:${String(ff).padStart(2, "0")}`;
}

function smpteToSeconds(tc: string, fps: number): number {
  const parts = tc.trim().split(/[:;]/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return 0;
  const [hh, mm, ss, ff] = parts;
  return Number(((hh * 3600 + mm * 60 + ss) + ff / fps).toFixed(3));
}

export function exportProjectEdl(
  project: ProjectIR,
  compiled?: CompiledProjectResult | null,
  fpsOverride?: number,
): string {
  const fps = fpsOverride ?? compiled?.fps ?? 24;
  const title = (project.project.name || "LARKSPUR_SEQUENCE").toUpperCase();
  const lines: string[] = [`TITLE: ${title}`, "FCM: NON-DROP FRAME", ""];

  if (compiled && compiled.segments.length > 0) {
    compiled.segments.forEach((seg, idx) => {
      const editNum = String(idx + 1).padStart(3, "0");
      const recIn = secondsToSmpte(seg.plan.startSeconds, fps);
      const recOut = secondsToSmpte(seg.plan.endSeconds, fps);
      const srcIn = secondsToSmpte(0, fps);
      const srcOut = secondsToSmpte(seg.plan.endSeconds - seg.plan.startSeconds, fps);
      lines.push(`${editNum}  AX       V     C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
      lines.push(`* FROM CLIP NAME: SEGMENT_${idx + 1}_${compiled.targetId.toUpperCase()}`);
      lines.push(
        `* COMMENT: visible=${seg.plan.requestedFrames}f locked=${seg.plan.lockedFrames}f gen=${seg.plan.generationFrames}f mode=${seg.mode}`,
      );
      lines.push("");
    });
  } else {
    const primaryClips = project.tracks
      .filter((t) => t.type === "actor")
      .flatMap((t) => t.clips)
      .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);

    primaryClips.forEach((clip, idx) => {
      const editNum = String(idx + 1).padStart(3, "0");
      const recIn = secondsToSmpte(clip.startTime, fps);
      const recOut = secondsToSmpte(clip.endTime, fps);
      const srcIn = secondsToSmpte(0, fps);
      const srcOut = secondsToSmpte(clip.endTime - clip.startTime, fps);
      lines.push(`${editNum}  AX       V     C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
      lines.push(`* FROM CLIP NAME: ${clip.id}`);
      if (clip.content.trim()) {
        lines.push(`* COMMENT: ${clip.content.trim().replace(/\r?\n/g, " ")}`);
      }
      lines.push("");
    });
  }

  return lines.join("\n").trim() + "\n";
}

const EDL_EVENT_RE =
  /^(\d{3})\s+\S+\s+(V|A|AA|B|NONE)\s+\S+\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})/;

export function importEdlAsProject(edlText: string, fps = 24, fallbackName = "Imported EDL Sequence"): ProjectIR {
  const lines = edlText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let title = fallbackName;

  interface EdlCut {
    channel: string;
    start: number;
    end: number;
    clipName: string;
    comment: string;
  }

  const cuts: EdlCut[] = [];
  let current: EdlCut | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.toUpperCase().startsWith("TITLE:")) {
      const parsed = line.slice(6).trim();
      if (parsed) title = parsed;
      continue;
    }
    const eventMatch = line.match(EDL_EVENT_RE);
    if (eventMatch) {
      const recIn = smpteToSeconds(eventMatch[5], fps);
      const recOut = smpteToSeconds(eventMatch[6], fps);
      if (recOut > recIn) {
        current = {
          channel: eventMatch[2],
          start: recIn,
          end: recOut,
          clipName: `Cut ${eventMatch[1]}`,
          comment: "",
        };
        cuts.push(current);
      } else {
        current = null;
      }
      continue;
    }
    if (current && line.startsWith("*")) {
      if (line.toUpperCase().startsWith("* FROM CLIP NAME:")) {
        current.clipName = line.slice(17).trim() || current.clipName;
      } else if (line.toUpperCase().startsWith("* COMMENT:")) {
        current.comment = [current.comment, line.slice(10).trim()].filter(Boolean).join(" ");
      }
    }
  }

  if (cuts.length === 0) {
    throw new Error("No valid CMX 3600 EDL edit events found");
  }

  const minOffset = Math.min(...cuts.map((c) => c.start));
  const normalizeOffset = minOffset >= 3600 ? minOffset : 0; // handle NLE 01:00:00:00 start TC cleanly!

  const project = createEmptyProject(title);
  const actorTrack = project.tracks.find((t) => t.type === "actor")!;
  const audioTrack = project.tracks.find((t) => t.type === "audio")!;
  let maxEnd = 0;

  for (const cut of cuts) {
    const start = Number(Math.max(0, cut.start - normalizeOffset).toFixed(3));
    const end = Number(Math.max(start + 0.1, cut.end - normalizeOffset).toFixed(3));
    maxEnd = Math.max(maxEnd, end);

    const content = cut.comment || cut.clipName;
    if (cut.channel === "A" || cut.channel === "AA") {
      audioTrack.clips.push(createClip("audio", start, end, { content, audioType: "ambient" }));
    } else {
      // Avoid overlap on actor body track by bumping start if needed
      let adjStart = start;
      for (const prev of actorTrack.clips) {
        if (adjStart < prev.endTime && end > prev.startTime) {
          adjStart = Number(prev.endTime.toFixed(3));
        }
      }
      if (end > adjStart + 0.05) {
        actorTrack.clips.push(createClip("body", adjStart, end, { content }));
      }
    }
  }

  project.project.durationSeconds = Number(Math.min(600, Math.max(1, maxEnd)).toFixed(2));
  return project;
}
