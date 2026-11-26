import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Plus, SkipBack, ZoomIn, ZoomOut } from "lucide-react";
import type { ClipKind, TimelineClip, TimelineTrack } from "@larkspur/ir";
import { useProjectStore } from "../store/useProjectStore";
import { useLayoutStore } from "../layout/useLayoutStore";
import { useI18n } from "../i18n/useI18nStore";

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

function formatTimecode(seconds: number, fps: number): string {
  const clamped = Math.max(0, seconds);
  const totalFrames = Math.floor(clamped * fps + 1e-4);
  const frames = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
}

function magneticSnap(value: number, anchors: number[], threshold = 0.14, gridStep = 0.1): number {
  let best = Math.round(value / gridStep) * gridStep;
  let bestDist = threshold;
  for (const anchor of anchors) {
    const dist = Math.abs(value - anchor);
    if (dist < bestDist) {
      bestDist = dist;
      best = anchor;
    }
  }
  return Number(best.toFixed(2));
}

export const TimelineStage: React.FC = () => {
  const { t } = useI18n();
  const {
    project,
    selection,
    timelineZoom,
    playheadSeconds,
    isPlaying,
    compileOutcome,
    setSelection,
    setTimelineZoom,
    setPlayheadSeconds,
    setIsPlaying,
    togglePlayback,
    pushHistorySnapshot,
    addClip,
    updateClip,
  } = useProjectStore();
  const focusOrOpenPanel = useLayoutStore((s) => s.focusOrOpenPanel);

  const rulerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);

  const duration = project.project.durationSeconds;
  const fps = compileOutcome.compiled?.fps ?? 24;
  const pxPerSecond = timelineZoom;
  const totalWidth = Math.max(640, Math.ceil(duration * pxPerSecond) + 120);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const state = useProjectStore.getState();
      const next = state.playheadSeconds + dt;
      if (next >= state.project.project.durationSeconds) {
        state.setPlayheadSeconds(state.project.project.durationSeconds);
        state.setIsPlaying(false);
        return;
      }
      state.setPlayheadSeconds(next);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const ticks = useMemo(() => {
    const step = pxPerSecond >= 150 ? 0.5 : pxPerSecond >= 75 ? 1 : 2;
    const out: number[] = [];
    for (let ts = 0; ts <= duration + 1e-6; ts += step) {
      out.push(Number(ts.toFixed(2)));
    }
    return out;
  }, [duration, pxPerSecond]);

  const segments = compileOutcome.compiled?.segments ?? [];

  const scrubFromClientX = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ts = Math.max(0, Math.min(duration, (clientX - rect.left) / pxPerSecond));
    setPlayheadSeconds(ts);
  };

  const beginRulerScrub = (event: React.PointerEvent) => {
    event.preventDefault();
    setIsPlaying(false);
    scrubFromClientX(event.clientX);
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";

    const onMove = (moveEvent: PointerEvent) => scrubFromClientX(moveEvent.clientX);
    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleWheel = (event: React.WheelEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const delta = event.deltaY > 0 ? -18 : 18;
      setTimelineZoom(timelineZoom + delta);
    }
  };

  const collectSnapAnchors = (excludeClipId: string): number[] => {
    const anchors = [0, duration, playheadSeconds];
    for (const seg of segments) {
      anchors.push(seg.plan.startSeconds, seg.plan.endSeconds);
    }
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        if (clip.id === excludeClipId) continue;
        anchors.push(clip.startTime, clip.endTime);
      }
    }
    return anchors;
  };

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
    const anchors = collectSnapAnchors(clip.id);
    const preDragSnapshot = structuredClone(useProjectStore.getState().project);
    let hasMoved = false;

    document.body.style.userSelect = "none";
    document.body.style.cursor = mode === "move" ? "grabbing" : "ew-resize";

    const handleMove = (moveEvent: PointerEvent) => {
      const deltaPx = moveEvent.clientX - startX;
      if (!hasMoved && Math.abs(deltaPx) < 2) return;
      if (!hasMoved) {
        hasMoved = true;
        pushHistorySnapshot(preDragSnapshot);
      }
      const deltaSeconds = deltaPx / pxPerSecond;
      if (mode === "move") {
        const rawStart = Math.max(0, Math.min(duration - clipLen, initialStart + deltaSeconds));
        const snappedStart = magneticSnap(rawStart, anchors);
        const clampedStart = Math.max(0, Math.min(duration - clipLen, snappedStart));
        const nextEnd = Number((clampedStart + clipLen).toFixed(2));
        setSnapGuideTime(anchors.some((a) => Math.abs(a - clampedStart) < 0.01) ? clampedStart : null);
        updateClip(track.id, clip.id, { startTime: Number(clampedStart.toFixed(2)), endTime: nextEnd }, false);
      } else if (mode === "resize-left") {
        const rawStart = Math.max(0, Math.min(initialEnd - 0.25, initialStart + deltaSeconds));
        const snappedStart = Math.max(0, Math.min(initialEnd - 0.25, magneticSnap(rawStart, anchors)));
        setSnapGuideTime(anchors.some((a) => Math.abs(a - snappedStart) < 0.01) ? snappedStart : null);
        updateClip(track.id, clip.id, { startTime: Number(snappedStart.toFixed(2)) }, false);
      } else {
        const rawEnd = Math.min(duration, Math.max(initialStart + 0.25, initialEnd + deltaSeconds));
        const snappedEnd = Math.min(duration, Math.max(initialStart + 0.25, magneticSnap(rawEnd, anchors)));
        setSnapGuideTime(anchors.some((a) => Math.abs(a - snappedEnd) < 0.01) ? snappedEnd : null);
        updateClip(track.id, clip.id, { endTime: Number(snappedEnd.toFixed(2)) }, false);
      }
    };

    const handleUp = () => {
      setSnapGuideTime(null);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const handleLaneDoubleClick = (event: React.MouseEvent<HTMLDivElement>, track: TimelineTrack) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const clickedTime = Math.max(
      0,
      Math.min(duration - 0.5, Number(((event.clientX - rect.left) / pxPerSecond).toFixed(1))),
    );
    const endTime = Number(Math.min(duration, clickedTime + 2.0).toFixed(1));
    const defaultKind: ClipKind = track.type === "actor" ? "body" : (track.type as ClipKind);
    addClip(track.id, defaultKind, clickedTime, endTime);
    focusOrOpenPanel("inspector");
  };

  const playheadLeft = playheadSeconds * pxPerSecond;

  return (
    <section className="timeline-wrapper" onWheel={handleWheel}>
      <div className="timeline-toolbar">
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            onClick={() => {
              setIsPlaying(false);
              setPlayheadSeconds(0);
            }}
            title={t("tl.jumpStart")}
          >
            <SkipBack size={13} />
          </button>
          <button className={isPlaying ? "primary" : ""} onClick={togglePlayback} title={t("tl.playPause")}>
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <span className="timecode-readout" title={t("tl.timecodeTooltip", { fps })}>
            {formatTimecode(playheadSeconds, fps)}
          </span>
          {compileOutcome.compiled && (
            <>
              <span className="badge accent">
                {t("tl.segBadge", { count: compileOutcome.compiled.segments.length })}
              </span>
              <span className="badge">
                {compileOutcome.compiled.width}×{compileOutcome.compiled.height} @ {fps}fps
              </span>
              <span className="badge teal">{compileOutcome.compiled.mode}</span>
            </>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="muted" style={{ fontSize: 11 }}>
            {t("tl.hint")}
          </span>
          <button onClick={() => setTimelineZoom(timelineZoom - 24)} title={t("tl.zoomOut")}>
            <ZoomOut size={13} />
          </button>
          <input
            type="range"
            min={36}
            max={320}
            value={timelineZoom}
            onChange={(e) => setTimelineZoom(Number(e.target.value))}
            style={{ width: 90, accentColor: "var(--accent)" }}
            title={t("tl.zoomIn")}
          />
          <button onClick={() => setTimelineZoom(timelineZoom + 24)} title={t("tl.zoomIn")}>
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="timeline-scroll">
        <div className="timeline-grid" style={{ width: totalWidth + 196 }}>
          <div className="ruler-row">
            <div className="track-label-col">
              <span className="muted" style={{ fontWeight: 600 }}>
                {t("tl.tracks")}
              </span>
              <span className="muted" style={{ fontFamily: "var(--font-mono)" }}>
                0–{duration}s
              </span>
            </div>
            <div
              ref={rulerRef}
              className="ruler-canvas"
              style={{ width: totalWidth, cursor: "ew-resize" }}
              onPointerDown={beginRulerScrub}
              title={t("tl.rulerTooltip")}
            >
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
              {ticks.map((ts) => (
                <div key={ts} className="ruler-tick" style={{ left: ts * pxPerSecond }}>
                  {ts}s
                </div>
              ))}
              <div className="playhead-cap" style={{ left: playheadLeft }} />
            </div>
          </div>

          {project.tracks.map((track) => {
            const laneMap = packLanes(track.clips);
            const laneCount = Math.max(1, ...[...laneMap.values()].map((v) => v + 1));
            const rowHeight = Math.max(52, laneCount * 42 + 12);
            const defaultKind: ClipKind = track.type === "actor" ? "body" : (track.type as ClipKind);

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
                      onClick={() => {
                        addClip(track.id, defaultKind);
                        focusOrOpenPanel("inspector");
                      }}
                      title={t("tl.addClip", { kind: defaultKind })}
                    >
                      <Plus size={11} />
                    </button>
                    {track.type === "actor" && (
                      <button
                        style={{ padding: "3px 6px", fontSize: 11 }}
                        onClick={() => {
                          addClip(track.id, "speech");
                          focusOrOpenPanel("inspector");
                        }}
                        title={t("tl.addSpeech")}
                      >
                        {t("tl.addSpeechBtn")}
                      </button>
                    )}
                  </div>
                </div>

                <div
                  className="track-lanes"
                  style={{ width: totalWidth, height: rowHeight }}
                  onDoubleClick={(e) => handleLaneDoubleClick(e, track)}
                >
                  {segments.map((seg) => {
                    const left = seg.plan.startSeconds * pxPerSecond;
                    const width = Math.max(2, (seg.plan.endSeconds - seg.plan.startSeconds) * pxPerSecond);
                    const lockWidth =
                      seg.plan.lockedFrames > 0 ? (seg.plan.lockedFrames / seg.fps) * pxPerSecond : 0;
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
                            title={t("tl.contextLockTooltip", { frames: seg.plan.lockedFrames })}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}

                  <div className="playhead-line" style={{ left: playheadLeft }} />
                  {snapGuideTime !== null && (
                    <div className="snap-guide-line" style={{ left: snapGuideTime * pxPerSecond }} />
                  )}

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
                          focusOrOpenPanel("inspector");
                        }}
                      >
                        <div
                          className="resize-handle left"
                          onPointerDown={(e) => beginDrag(e, track, clip, "resize-left")}
                        />
                        <div className="clip-title">
                          [{clip.kind}] {clip.content || t("tl.emptyClip")}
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
