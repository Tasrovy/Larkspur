import React, { useMemo } from "react";
import { Plus, ZoomIn, ZoomOut } from "lucide-react";
import type { ClipKind, TimelineClip, TimelineTrack } from "@larkspur/ir";
import { useProjectStore } from "../store/useProjectStore";

function packLanes(clips: TimelineClip[]): Map<string, number> {
  const sorted = [...clips].sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  const laneEnds: number[] = [];
  const assignment = new Map<string, number>();
  for (const clip of sorted) {
    let laneIndex = laneEnds.findIndex((end) => end <= clip.startTime + 1e-6);
    if (laneIndex === -1) {
      laneIndex = laneEnds.length;
      laneEnds.push(clip.endTime);
    } else {
      laneEnds[laneIndex] = clip.endTime;
    }
    assignment.set(clip.id, laneIndex);
  }
  return assignment;
}

function snap(value: number, step = 0.1): number {
  return Math.round(value / step) * step;
}

export const TimelineStage: React.FC = () => {
  const {
    project,
    selection,
    timelineZoom,
    compileOutcome,
    setSelection,
    setTimelineZoom,
    addClip,
    updateClip,
  } = useProjectStore();

  const duration = project.project.durationSeconds;
  const pxPerSecond = timelineZoom;
  const totalWidth = Math.max(640, Math.ceil(duration * pxPerSecond) + 80);

  const ticks = useMemo(() => {
    const step = pxPerSecond >= 120 ? 0.5 : pxPerSecond >= 65 ? 1 : 2;
    const out: number[] = [];
    for (let t = 0; t <= duration + 1e-6; t += step) {
      out.push(Number(t.toFixed(2)));
    }
    return out;
  }, [duration, pxPerSecond]);

  const segments = compileOutcome.compiled?.segments ?? [];

  const beginDrag = (
    event: React.PointerEvent,
    track: TimelineTrack,
    clip: TimelineClip,
    mode: "move" | "resize-left" | "resize-right",
  ) => {
    event.stopPropagation();
    setSelection({ kind: "clip", trackId: track.id, clipId: clip.id });
    const startX = event.clientX;
    const initialStart = clip.startTime;
    const initialEnd = clip.endTime;
    const clipLen = initialEnd - initialStart;

    const handleMove = (moveEvent: PointerEvent) => {
      const deltaSeconds = (moveEvent.clientX - startX) / pxPerSecond;
      if (mode === "move") {
        let nextStart = snap(initialStart + deltaSeconds);
        nextStart = Math.max(0, Math.min(duration - clipLen, nextStart));
        const nextEnd = Number((nextStart + clipLen).toFixed(2));
        updateClip(track.id, clip.id, { startTime: Number(nextStart.toFixed(2)), endTime: nextEnd }, false);
      } else if (mode === "resize-left") {
        let nextStart = snap(initialStart + deltaSeconds);
        nextStart = Math.max(0, Math.min(initialEnd - 0.25, nextStart));
        updateClip(track.id, clip.id, { startTime: Number(nextStart.toFixed(2)) }, false);
      } else {
        let nextEnd = snap(initialEnd + deltaSeconds);
        nextEnd = Math.min(duration, Math.max(initialStart + 0.25, nextEnd));
        updateClip(track.id, clip.id, { endTime: Number(nextEnd.toFixed(2)) }, false);
      }
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  return (
    <section className="timeline-wrapper">
      <div className="timeline-toolbar">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: 12 }}>Director Timeline</strong>
          {compileOutcome.compiled && (
            <>
              <span className="badge accent">
                {compileOutcome.compiled.segments.length} segment(s)
              </span>
              <span className="badge">
                {compileOutcome.compiled.width}×{compileOutcome.compiled.height} @ {compileOutcome.compiled.fps}fps
              </span>
              <span className="badge teal">{compileOutcome.compiled.mode}</span>
            </>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button onClick={() => setTimelineZoom(timelineZoom - 20)} title="Zoom Out">
            <ZoomOut size={13} />
          </button>
          <span className="muted" style={{ fontFamily: "var(--font-mono)", minWidth: 52, textAlign: "center" }}>
            {timelineZoom}px/s
          </span>
          <button onClick={() => setTimelineZoom(timelineZoom + 20)} title="Zoom In">
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      <div className="timeline-scroll">
        <div className="timeline-grid" style={{ width: totalWidth + 196 }}>
          <div className="ruler-row">
            <div className="track-label-col">
              <span className="muted" style={{ fontWeight: 600 }}>
                Tracks
              </span>
              <span className="muted" style={{ fontFamily: "var(--font-mono)" }}>
                0–{duration}s
              </span>
            </div>
            <div className="ruler-canvas" style={{ width: totalWidth }}>
              {segments.map((seg) => {
                const left = seg.plan.startSeconds * pxPerSecond;
                const width = Math.max(2, (seg.plan.endSeconds - seg.plan.startSeconds) * pxPerSecond);
                return (
                  <div
                    key={seg.plan.segmentIndex}
                    className={`segment-band ${seg.plan.segmentIndex % 2 === 1 ? "odd" : ""}`}
                    style={{ left, width }}
                  >
                    <span
                      style={{
                        position: "absolute",
                        right: 4,
                        top: 2,
                        fontSize: 10,
                        fontFamily: "var(--font-mono)",
                        color: "var(--accent-strong)",
                      }}
                    >
                      S{seg.plan.segmentIndex + 1} ({seg.plan.generationFrames}f)
                    </span>
                  </div>
                );
              })}
              {ticks.map((t) => (
                <div key={t} className="ruler-tick" style={{ left: t * pxPerSecond }}>
                  {t}s
                </div>
              ))}
            </div>
          </div>

          {project.tracks.map((track) => {
            const laneMap = packLanes(track.clips);
            const laneCount = Math.max(1, ...[...laneMap.values()].map((v) => v + 1));
            const rowHeight = Math.max(54, laneCount * 42 + 12);

            const defaultKind: ClipKind =
              track.type === "actor" ? "body" : (track.type as ClipKind);

            return (
              <div key={track.id} className="track-row" style={{ minHeight: rowHeight }}>
                <div className="track-label-col">
                  <div style={{ overflow: "hidden" }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 12,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {track.name}
                    </div>
                    <div className="muted" style={{ fontSize: 10, textTransform: "uppercase" }}>
                      {track.type} · {track.clips.length}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 3 }}>
                    <button
                      style={{ padding: "3px 6px", fontSize: 11 }}
                      onClick={() => addClip(track.id, defaultKind)}
                      title={`Add ${defaultKind} clip`}
                    >
                      <Plus size={11} />
                    </button>
                    {track.type === "actor" && (
                      <button
                        style={{ padding: "3px 6px", fontSize: 11 }}
                        onClick={() => addClip(track.id, "speech")}
                        title="Add speech clip"
                      >
                        +Say
                      </button>
                    )}
                  </div>
                </div>

                <div className="track-lanes" style={{ width: totalWidth, height: rowHeight }}>
                  {segments.map((seg) => {
                    const left = seg.plan.startSeconds * pxPerSecond;
                    const width = Math.max(2, (seg.plan.endSeconds - seg.plan.startSeconds) * pxPerSecond);
                    const lockWidth =
                      seg.plan.lockedFrames > 0
                        ? (seg.plan.lockedFrames / seg.fps) * pxPerSecond
                        : 0;
                    return (
                      <React.Fragment key={seg.plan.segmentIndex}>
                        <div
                          className={`segment-band ${seg.plan.segmentIndex % 2 === 1 ? "odd" : ""}`}
                          style={{ left, width }}
                        />
                        {lockWidth > 0 && (
                          <div
                            className="segment-lock-zone"
                            style={{ left: Math.max(0, left - lockWidth), width: lockWidth }}
                            title={`Context Lock: ${seg.plan.lockedFrames} frames from previous segment`}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}

                  {track.clips.map((clip) => {
                    const lane = laneMap.get(clip.id) ?? 0;
                    const left = clip.startTime * pxPerSecond;
                    const width = Math.max(24, (clip.endTime - clip.startTime) * pxPerSecond);
                    const isSelected =
                      selection.kind === "clip" &&
                      selection.trackId === track.id &&
                      selection.clipId === clip.id;
                    return (
                      <div
                        key={clip.id}
                        className={`clip-block kind-${clip.kind} ${isSelected ? "selected" : ""}`}
                        style={{ left, width, top: 8 + lane * 42 }}
                        onPointerDown={(e) => beginDrag(e, track, clip, "move")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelection({ kind: "clip", trackId: track.id, clipId: clip.id });
                        }}
                      >
                        <div
                          className="resize-handle left"
                          onPointerDown={(e) => beginDrag(e, track, clip, "resize-left")}
                        />
                        <div className="clip-title">
                          [{clip.kind}] {clip.content || "(empty)"}
                        </div>
                        <div className="clip-sub">
                          {clip.startTime.toFixed(1)}s–{clip.endTime.toFixed(1)}s
                          {clip.reference ? ` · ref:${clip.reference.role}` : ""}
                        </div>
                        <div
                          className="resize-handle right"
                          onPointerDown={(e) => beginDrag(e, track, clip, "resize-right")}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
