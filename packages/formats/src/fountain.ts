import {
  createCharacter,
  createClip,
  createEmptyProject,
  createId,
  type CharacterEntry,
  type ProjectIR,
} from "@larkspur/ir";

export function exportProjectFountain(project: ProjectIR): string {
  const actorMap: Record<string, string> = {};
  const charById = new Map<string, CharacterEntry>();
  for (const c of project.characters) {
    const name = c.card.name.trim() || c.actorId;
    actorMap[c.actorId] = name;
    charById.set(c.id, c);
  }
  const resolveMacros = (text: string) =>
    text.replace(/\{(actor_[1-9][0-9]*)\}/g, (_, id: string) => actorMap[id] ?? id);

  const lines: string[] = [
    `Title: ${project.project.name || "Untitled Larkspur Project"}`,
    `Notes: Exported by Larkspur (${project.project.durationSeconds}s, ${project.project.aspectRatio})`,
    "",
  ];

  const location = (
    project.environment.instance.locationOverride ||
    project.environment.card.location ||
    project.environment.card.name ||
    "LOCATION"
  ).toUpperCase();
  const timeWeather = (
    project.environment.instance.timeWeatherOverride ||
    project.environment.card.defaultTimeWeather ||
    "CONTINUOUS"
  ).toUpperCase();
  lines.push(`INT./EXT. ${location} - ${timeWeather}`, "");

  if (project.style.style) {
    lines.push(`[[Visual Style: ${resolveMacros(project.style.style)}]]`, "");
  }

  interface EventItem {
    start: number;
    end: number;
    trackType: string;
    ownerId: string | null;
    kind: string;
    content: string;
    delivery: string;
    speechType: string;
  }

  const events: EventItem[] = [];
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!clip.content.trim()) continue;
      events.push({
        start: clip.startTime,
        end: clip.endTime,
        trackType: track.type,
        ownerId: track.ownerId,
        kind: clip.kind,
        content: resolveMacros(clip.content.trim()),
        delivery: clip.speech?.delivery ? resolveMacros(clip.speech.delivery.trim()) : "",
        speechType: clip.speech?.speechType ?? "on-screen",
      });
    }
  }
  events.sort((a, b) => a.start - b.start || a.end - b.end);

  for (const ev of events) {
    if (ev.kind === "speech") {
      const char = ev.ownerId ? charById.get(ev.ownerId) : undefined;
      const cue = (char?.card.name || "CHARACTER").toUpperCase();
      const voSuffix = ev.speechType === "off-screen voiceover" ? " (V.O.)" : "";
      lines.push(`${cue}${voSuffix}`);
      if (ev.delivery) lines.push(`(${ev.delivery})`);
      lines.push(ev.content, "");
    } else if (ev.kind === "camera") {
      lines.push(`[[Camera ${ev.start}s-${ev.end}s: ${ev.content}]]`, "");
    } else if (ev.kind === "lighting") {
      lines.push(`[[Lighting ${ev.start}s-${ev.end}s: ${ev.content}]]`, "");
    } else if (ev.kind === "audio") {
      lines.push(`[[Audio ${ev.start}s-${ev.end}s: ${ev.content}]]`, "");
    } else {
      lines.push(ev.content, "");
    }
  }

  return lines.join("\n").trim() + "\n";
}

const SCENE_HEADING_RE = /^(?:INT\.|EXT\.|INT\/EXT\.|INT\.\/EXT\.|EST\.|I\/E\.)\s*(.+)$/i;
const CHARACTER_CUE_RE = /^([A-Z0-9][A-Z0-9 .'-]{1,28})(?:\s*\((V\.O\.|O\.S\.|CONT'D)\))?$/;

export function importFountainAsProject(fountainText: string, fallbackName = "Imported Screenplay"): ProjectIR {
  const rawLines = fountainText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let title = fallbackName;
  let sceneLocation = "";
  let sceneTimeWeather = "";

  type ParsedBlock =
    | { type: "dialogue"; character: string; voiceover: boolean; delivery: string; line: string }
    | { type: "action"; text: string }
    | {
        type: "note";
        kind: "camera" | "lighting" | "audio" | "style";
        text: string;
        startTime?: number;
        endTime?: number;
      };

  const blocks: ParsedBlock[] = [];
  let i = 0;

  // Parse optional Fountain title page metadata
  while (i < rawLines.length && /^[A-Za-z ]+:\s*/.test(rawLines[i])) {
    const match = rawLines[i].match(/^([A-Za-z ]+):\s*(.*)$/);
    if (match) {
      const key = match[1].trim().toLowerCase();
      if (key === "title" && match[2].trim()) title = match[2].trim();
    }
    i += 1;
  }

  while (i < rawLines.length) {
    const line = rawLines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    const noteMatch = line.match(
      /^\[\[(Camera|Lighting|Audio|Visual Style)(?:\s+(\d+(?:\.\d+)?)s-(\d+(?:\.\d+)?)s)?[^:]*:\s*(.+)\]\]$/i,
    );
    if (noteMatch) {
      const kindRaw = noteMatch[1].toLowerCase();
      const kind =
        kindRaw === "camera"
          ? "camera"
          : kindRaw === "lighting"
            ? "lighting"
            : kindRaw === "audio"
              ? "audio"
              : "style";
      const startTime = noteMatch[2] !== undefined ? Number(noteMatch[2]) : undefined;
      const endTime = noteMatch[3] !== undefined ? Number(noteMatch[3]) : undefined;
      blocks.push({ type: "note", kind, text: noteMatch[4].trim(), startTime, endTime });
      i += 1;
      continue;
    }

    const sceneMatch = line.match(SCENE_HEADING_RE);
    if (sceneMatch) {
      const parts = sceneMatch[1].split(/\s+-\s+/);
      sceneLocation = parts[0]?.trim() || sceneLocation;
      sceneTimeWeather = parts.slice(1).join(" - ").trim() || sceneTimeWeather;
      i += 1;
      continue;
    }

    const charMatch = line.match(CHARACTER_CUE_RE);
    const nextLine = rawLines[i + 1]?.trim() ?? "";
    if (charMatch && nextLine && !SCENE_HEADING_RE.test(nextLine)) {
      const charName = charMatch[1]
        .trim()
        .toLowerCase()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      const voiceover = charMatch[2] === "V.O." || charMatch[2] === "O.S.";
      i += 1;
      let delivery = "";
      const spokenLines: string[] = [];
      while (i < rawLines.length && rawLines[i].trim()) {
        const cur = rawLines[i].trim();
        if (cur.startsWith("(") && cur.endsWith(")") && !delivery) {
          delivery = cur.slice(1, -1).trim();
        } else {
          spokenLines.push(cur);
        }
        i += 1;
      }
      if (spokenLines.length > 0) {
        blocks.push({
          type: "dialogue",
          character: charName,
          voiceover,
          delivery,
          line: spokenLines.join(" "),
        });
      }
      continue;
    }

    blocks.push({ type: "action", text: line });
    i += 1;
  }

  const project = createEmptyProject(title);
  if (sceneLocation) {
    project.environment.card.name = sceneLocation;
    project.environment.card.location = sceneLocation;
  }
  if (sceneTimeWeather) {
    project.environment.card.defaultTimeWeather = sceneTimeWeather;
  }

  const charByLower = new Map<string, CharacterEntry>();
  let usedDefaultChar = false;

  const ensureCharacter = (name: string): CharacterEntry => {
    const key = name.toLowerCase();
    const existing = charByLower.get(key);
    if (existing) return existing;

    if (!usedDefaultChar) {
      usedDefaultChar = true;
      project.characters[0].card.name = name;
      const t = project.tracks.find((tr) => tr.type === "actor" && tr.ownerId === project.characters[0].id);
      if (t) t.name = `${name} (${project.characters[0].actorId})`;
      charByLower.set(key, project.characters[0]);
      return project.characters[0];
    }

    const nextIdx = project.characters.length + 1;
    const created = createCharacter(nextIdx, {
      id: createId("char"),
      actorId: `actor_${nextIdx}`,
      card: {
        name,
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
    project.characters.push(created);
    const actorCount = project.tracks.filter((t) => t.type === "actor").length;
    project.tracks.splice(actorCount, 0, {
      id: `track_${created.id}`,
      name: `${name} (${created.actorId})`,
      type: "actor",
      ownerId: created.id,
      clips: [],
    });
    charByLower.set(key, created);
    return created;
  };

  let cursor = 0;
  let maxEnd = 0;
  for (const block of blocks) {
    if (block.type === "note") {
      if (block.kind === "style") {
        project.style.style = block.text;
        continue;
      }
      const track = project.tracks.find((t) => t.type === block.kind);
      if (track) {
        const lastEnd =
          block.kind === "audio"
            ? 0
            : track.clips.reduce((acc, c) => Math.max(acc, c.endTime), 0);
        const start =
          block.startTime !== undefined ? Math.max(lastEnd, block.startTime) : Math.max(lastEnd, cursor);
        const end =
          block.endTime !== undefined && block.endTime > start
            ? Number(block.endTime.toFixed(2))
            : Number((start + 2.5).toFixed(2));
        track.clips.push(createClip(block.kind, start, end, { content: block.text }));
        maxEnd = Math.max(maxEnd, end);
      }
      continue;
    }

    if (block.type === "dialogue") {
      const char = ensureCharacter(block.character);
      const track = project.tracks.find((t) => t.type === "actor" && t.ownerId === char.id)!;
      const wordCount = block.line.split(/\s+/).length;
      const dur = Number(Math.min(6, Math.max(1.8, wordCount * 0.38)).toFixed(2));
      const lastSpeechEnd = track.clips
        .filter((c) => c.kind === "speech")
        .reduce((acc, c) => Math.max(acc, c.endTime), 0);
      const start = Math.max(cursor, lastSpeechEnd);
      const end = Number((start + dur).toFixed(2));
      track.clips.push(
        createClip("speech", start, end, {
          content: block.line,
          speech: {
            language: /[\u4e00-\u9fa5]/.test(block.line) ? "Chinese" : "English",
            variant: "",
            accent: "",
            pronunciation: "",
            delivery: block.delivery,
            speechType: block.voiceover ? "off-screen voiceover" : "on-screen",
          },
        }),
      );
      cursor = end;
      maxEnd = Math.max(maxEnd, end);
    } else {
      const actor = project.characters[0];
      const track = project.tracks.find((t) => t.type === "actor" && t.ownerId === actor.id)!;
      const dur = 3.0;
      const lastBodyEnd = track.clips
        .filter((c) => c.kind === "body")
        .reduce((acc, c) => Math.max(acc, c.endTime), 0);
      const start = Math.max(cursor, lastBodyEnd);
      const end = Number((start + dur).toFixed(2));
      track.clips.push(createClip("body", start, end, { content: block.text }));
      cursor = end;
      maxEnd = Math.max(maxEnd, end);
    }
  }

  project.project.durationSeconds = Number(Math.max(3, Math.min(600, maxEnd || 5)).toFixed(2));
  return project;
}
