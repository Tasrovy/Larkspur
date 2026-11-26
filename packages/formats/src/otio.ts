import {
  createCharacter,
  createClip,
  createEmptyProject,
  createId,
  type AudioCategory,
  type ClipKind,
  type ContinuityMode,
  type ProjectIR,
  type TimelineTrack,
  type TrackType,
} from "@larkspur/ir";

interface OtioRationalTime {
  OTIO_SCHEMA: "RationalTime.1";
  rate: number;
  value: number;
}

interface OtioTimeRange {
  OTIO_SCHEMA: "TimeRange.1";
  start_time: OtioRationalTime;
  duration: OtioRationalTime;
}

interface OtioClip {
  OTIO_SCHEMA: "Clip.1";
  name: string;
  source_range: OtioTimeRange;
  metadata?: Record<string, unknown>;
}

interface OtioGap {
  OTIO_SCHEMA: "Gap.1";
  name: string;
  source_range: OtioTimeRange;
}

interface OtioTrack {
  OTIO_SCHEMA: "Track.1";
  name: string;
  kind: "Video" | "Audio";
  children: Array<OtioClip | OtioGap>;
  metadata?: Record<string, unknown>;
}

interface OtioTimeline {
  OTIO_SCHEMA: "Timeline.1";
  name: string;
  global_start_time: OtioRationalTime;
  metadata?: Record<string, unknown>;
  tracks: {
    OTIO_SCHEMA: "Stack.1";
    name: string;
    children: OtioTrack[];
  };
}

function rt(seconds: number, rate: number): OtioRationalTime {
  return {
    OTIO_SCHEMA: "RationalTime.1",
    rate,
    value: Math.round(seconds * rate * 1000) / 1000,
  };
}

export function exportProjectOtio(project: ProjectIR, fps = 24): string {
  const charById = new Map(project.characters.map((c) => [c.id, c]));

  const otioTracks: OtioTrack[] = project.tracks.map((track) => {
    const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
    const children: Array<OtioClip | OtioGap> = [];
    let cursor = 0;

    for (const clip of sorted) {
      if (clip.startTime > cursor + 1e-4) {
        children.push({
          OTIO_SCHEMA: "Gap.1",
          name: "",
          source_range: {
            OTIO_SCHEMA: "TimeRange.1",
            start_time: rt(0, fps),
            duration: rt(clip.startTime - cursor, fps),
          },
        });
      }
      children.push({
        OTIO_SCHEMA: "Clip.1",
        name: clip.content.slice(0, 80) || clip.id,
        source_range: {
          OTIO_SCHEMA: "TimeRange.1",
          start_time: rt(clip.startTime, fps),
          duration: rt(Math.max(0.05, clip.endTime - clip.startTime), fps),
        },
        metadata: {
          larkspur: {
            id: clip.id,
            kind: clip.kind,
            startTime: clip.startTime,
            endTime: clip.endTime,
            content: clip.content,
            quality: clip.quality,
            result: clip.result,
            speech: clip.speech ?? null,
            audioType: clip.audioType,
            continuityMode: clip.continuityMode ?? "full",
          },
        },
      });
      cursor = Math.max(cursor, clip.endTime);
    }

    const actor = track.ownerId ? charById.get(track.ownerId) : undefined;
    return {
      OTIO_SCHEMA: "Track.1",
      name: track.name,
      kind: track.type === "audio" ? "Audio" : "Video",
      children,
      metadata: {
        larkspur: {
          trackId: track.id,
          trackType: track.type,
          ownerId: track.ownerId,
          actorId: actor?.actorId ?? null,
          characterName: actor?.card.name ?? null,
        },
      },
    };
  });

  const timeline: OtioTimeline = {
    OTIO_SCHEMA: "Timeline.1",
    name: project.project.name || "Larkspur Timeline",
    global_start_time: rt(0, fps),
    metadata: {
      larkspur: {
        format: project.format,
        version: project.version,
        aspectRatio: project.project.aspectRatio,
        promptLanguage: project.project.promptLanguage,
        durationSeconds: project.project.durationSeconds,
        characters: project.characters,
        style: project.style,
        environment: project.environment,
        assets: project.assets,
      },
    },
    tracks: {
      OTIO_SCHEMA: "Stack.1",
      name: "tracks",
      children: otioTracks,
    },
  };

  return JSON.stringify(timeline, null, 2);
}

function rtToSeconds(time?: { rate?: number; value?: number }): number {
  if (!time || !Number.isFinite(time.value) || !Number.isFinite(time.rate) || !time.rate) return 0;
  return Number((Number(time.value) / Number(time.rate)).toFixed(3));
}

export function importOtioAsProject(otioJsonText: string): ProjectIR {
  const raw = JSON.parse(otioJsonText) as Partial<OtioTimeline>;
  if (!raw || raw.OTIO_SCHEMA !== "Timeline.1" || !raw.tracks || !Array.isArray(raw.tracks.children)) {
    throw new Error("Invalid OpenTimelineIO (.otio) file: expected Timeline.1 with tracks Stack.1");
  }

  const project = createEmptyProject(raw.name || "Imported OTIO Timeline");
  const meta = (raw.metadata?.larkspur as Record<string, unknown> | undefined) ?? {};

  if (Array.isArray(meta.characters) && meta.characters.length > 0) {
    project.characters = structuredClone(meta.characters) as ProjectIR["characters"];
  }
  if (meta.style && typeof meta.style === "object") {
    project.style = structuredClone(meta.style) as ProjectIR["style"];
  }
  if (meta.environment && typeof meta.environment === "object") {
    project.environment = structuredClone(meta.environment) as ProjectIR["environment"];
  }
  if (Array.isArray(meta.assets)) {
    project.assets = structuredClone(meta.assets) as ProjectIR["assets"];
  }
  if (meta.promptLanguage === "zh" || meta.promptLanguage === "en") {
    project.project.promptLanguage = meta.promptLanguage;
  }

  const importedTracks: TimelineTrack[] = [];
  let maxEnd = Number(meta.durationSeconds) || 0;

  for (const [trackIdx, otioTrack] of raw.tracks.children.entries()) {
    const tMeta = (otioTrack.metadata?.larkspur as Record<string, unknown> | undefined) ?? {};
    const inferredType: TrackType =
      tMeta.trackType === "actor" ||
      tMeta.trackType === "camera" ||
      tMeta.trackType === "lighting" ||
      tMeta.trackType === "environment" ||
      tMeta.trackType === "audio"
        ? (tMeta.trackType as TrackType)
        : otioTrack.kind === "Audio"
          ? "audio"
          : trackIdx === 0
            ? "actor"
            : "camera";

    let ownerId: string | null = typeof tMeta.ownerId === "string" ? tMeta.ownerId : null;
    if (inferredType === "actor") {
      if (!ownerId || !project.characters.some((c) => c.id === ownerId)) {
        if (trackIdx === 0 && project.characters[0]) {
          ownerId = project.characters[0].id;
        } else {
          const nextNum = project.characters.length + 1;
          const char = createCharacter(nextNum, {
            id: createId("char"),
            actorId: `actor_${nextNum}`,
            card: {
              name: otioTrack.name || `Character ${nextNum}`,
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
          project.characters.push(char);
          ownerId = char.id;
        }
      }
    } else {
      ownerId = null;
    }

    const clips = [];
    let cursor = 0;

    for (const item of otioTrack.children ?? []) {
      const dur = rtToSeconds(item.source_range?.duration);
      if (item.OTIO_SCHEMA === "Gap.1") {
        cursor += dur;
        continue;
      }
      if (item.OTIO_SCHEMA !== "Clip.1") continue;

      const cMeta = (item.metadata?.larkspur as Record<string, unknown> | undefined) ?? {};
      const startTime =
        typeof cMeta.startTime === "number" ? cMeta.startTime : Number(cursor.toFixed(3));
      const endTime =
        typeof cMeta.endTime === "number"
          ? cMeta.endTime
          : Number((startTime + Math.max(0.1, dur)).toFixed(3));
      const kind: ClipKind =
        typeof cMeta.kind === "string"
          ? (cMeta.kind as ClipKind)
          : inferredType === "actor"
            ? "body"
            : (inferredType as ClipKind);

      clips.push(
        createClip(kind, startTime, endTime, {
          id: typeof cMeta.id === "string" ? cMeta.id : createId("clip"),
          content: typeof cMeta.content === "string" ? cMeta.content : item.name || "",
          quality: typeof cMeta.quality === "string" ? cMeta.quality : "",
          result: typeof cMeta.result === "string" ? cMeta.result : "",
          speech: (cMeta.speech as ProjectIR["tracks"][number]["clips"][number]["speech"]) ?? null,
          audioType: (cMeta.audioType as AudioCategory | undefined) ?? (kind === "audio" ? "ambient" : undefined),
          continuityMode: (cMeta.continuityMode as ContinuityMode | undefined) ?? "full",
        }),
      );
      cursor = Math.max(cursor, endTime);
      maxEnd = Math.max(maxEnd, endTime);
    }

    importedTracks.push({
      id: typeof tMeta.trackId === "string" ? tMeta.trackId : createId("track"),
      name: otioTrack.name || `Track ${trackIdx + 1}`,
      type: inferredType,
      ownerId,
      clips,
    });
  }

  for (const requiredType of ["camera", "lighting", "environment", "audio"] as const) {
    if (!importedTracks.some((t) => t.type === requiredType)) {
      importedTracks.push({
        id: `track_${requiredType}`,
        name: requiredType[0].toUpperCase() + requiredType.slice(1),
        type: requiredType,
        ownerId: null,
        clips: [],
      });
    }
  }

  project.tracks = importedTracks;
  project.project.durationSeconds = Number(Math.min(600, Math.max(0.5, maxEnd || 5)).toFixed(2));
  return project;
}
