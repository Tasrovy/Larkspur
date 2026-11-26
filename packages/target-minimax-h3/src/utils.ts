import type { AspectRatio, TimelineClip } from "@larkspur/ir";
import { H3_ASPECT_RATIOS, H3_FPS } from "./capabilities.js";

const LEGACY_PROMPT_DEFAULTS = new Set(
  [
    "A young woman with long black hair wearing a dark red coat",
    "Live-action cinematic realism",
    "Natural materials and physically coherent motion",
    "A restrained cinematic color palette",
    "Fine, stable image detail without flicker",
    "natural pronunciation with clear articulation",
    "A pedestrian bridge above a city street",
    "Distant traffic lanes and neon signs are visible beyond the railing",
    "{actor_1} raises her right hand naturally",
    "The movement is physically natural and controlled",
    "{actor_1} keeps her right hand raised",
    "The camera begins at eye level in a medium shot, keeping {actor_1} centered",
    "It slowly pushes toward {actor_1}",
    "A shallow depth of field keeps {actor_1}'s face sharp",
    "The camera holds on the final framing",
    "Cool city light separates {actor_1} from the background",
    "The lighting remains stable without flicker",
    "The final lighting state remains stable",
    "Rain, wind, and distant traffic remain naturally audible",
    "The sound remains soft and spatially coherent",
    "The rain gradually becomes heavier",
    "The change occurs continuously and naturally",
    "Heavy rain continues",
  ].map((item) => item.toLowerCase().replace(/[ .]+$/, "")),
);

const SUBJECT_PREFIXES = ["the character", "the woman", "the man", "the girl", "the boy", "she", "he"];

const ZH_REFERENCE_TEXT: Record<string, string> = {
  "Preserve identity and fixed appearance throughout the video.": "保留人物身份与外观。",
  "Preserve identity and appearance.": "保留人物身份与外观。",
  "Use the picture for visual style only without copying subject identity.": "仅使用图片的视觉风格，不复制其中的主体身份。",
  "Use the picture for location and spatial layout only.": "仅使用图片中的地点与空间布局。",
};

export function h3FrameIndex(seconds: number): number {
  return Math.floor(Number(seconds) * H3_FPS + 0.5);
}

export function h3FrameTime(frame: number): number {
  return frame / H3_FPS;
}

export function h3Text(value?: string | null): string {
  return value ? value.trim() : "";
}

export function h3PromptText(value?: string | null): string {
  const cleaned = h3Text(value);
  if (!cleaned) return "";
  const normalized = cleaned.toLowerCase().replace(/[ .]+$/, "");
  return LEGACY_PROMPT_DEFAULTS.has(normalized) ? "" : cleaned;
}

export function h3Sentence(value?: string | null): string {
  const cleaned = h3Text(value);
  if (!cleaned) return "";
  const target = cleaned.endsWith("</d>") ? cleaned.slice(0, -4).trimEnd() : cleaned;
  if (!target || !/[.!?。！？]$/.test(target)) {
    return `${cleaned}.`;
  }
  return cleaned;
}

export function h3Time(seconds: number): string {
  const rounded = Math.round(seconds * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}`;
}

export function h3Resolved(defaultValue: string, overrideValue: string): string {
  return h3Sentence(overrideValue) || h3Sentence(defaultValue);
}

export function h3LowerFirst(value: string): string {
  const cleaned = h3Text(value);
  return cleaned ? cleaned[0].toLowerCase() + cleaned.slice(1) : "";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function h3StripLeadingSubject(value: string, name = ""): string {
  const cleaned = h3Text(value);
  if (!cleaned) return "";
  const lowered = cleaned.toLowerCase();
  const prefixes = h3Text(name) ? [h3Text(name).toLowerCase(), ...SUBJECT_PREFIXES] : SUBJECT_PREFIXES;
  for (const prefix of prefixes) {
    if (lowered.startsWith(`${prefix} `)) {
      let remainder = cleaned.slice(prefix.length).trimStart();
      if (remainder.toLowerCase().startsWith("'s ")) {
        remainder = `is ${remainder.slice(3).trimStart()}`;
      }
      return h3Text(remainder);
    }
    if (lowered.startsWith(`${prefix}'s `)) {
      return h3Text(`is ${cleaned.slice(prefix.length + 3).trimStart()}`);
    }
  }
  return cleaned;
}

export function h3CardDescription(value: string, name = ""): string {
  let out = h3Sentence(h3StripLeadingSubject(value, name));
  if (out.toLowerCase().startsWith("is ")) {
    out = h3Sentence(out.slice(3));
  }
  return out;
}

export function h3StartsWithActor(value: string, token: string, name: string): boolean {
  const cleaned = h3Text(value);
  if (cleaned.startsWith(token)) return true;
  if (name) {
    return new RegExp(`^${escapeRegExp(name)}(?!\\w)`, "i").test(cleaned);
  }
  return false;
}

export function h3ActorState(label: string, defaultValue: string, overrideValue: string, name = ""): string {
  const raw = h3Text(overrideValue) || h3Text(defaultValue);
  if (!raw) return "";
  if (h3StartsWithActor(raw, label, name)) {
    return h3Sentence(raw);
  }
  const legacyName = label.includes(" (S") ? label.split(" (S")[0] : "";
  const stripped = h3StripLeadingSubject(raw, legacyName);
  if (!stripped) return "";
  return h3Sentence(`${label} ${stripped}`);
}

export function h3SummaryClause(value: string): string {
  const cleaned = h3PromptText(value);
  const first = cleaned.split(/(?<=[.!?。！？])\s+/)[0] ?? "";
  return first.replace(/[.!?。！？]+$/, "");
}

export function h3ReferenceText(value: string, chinese: boolean): string {
  const cleaned = h3Text(value);
  return chinese ? ZH_REFERENCE_TEXT[cleaned] ?? cleaned : cleaned;
}

export function h3BindActorTokens(value: string, actorLabels: Record<string, string>): string {
  const cleaned = h3Text(value);
  if (!cleaned) return "";
  const replaced = cleaned.replace(/\{(actor[^}]*)\}/g, (match, actorId: string) => {
    if (!/^actor_[1-9][0-9]*$/.test(actorId)) {
      throw new Error(`Invalid actor placeholder ${match}; use {actor_1}, {actor_2}, and so on`);
    }
    if (!(actorId in actorLabels)) {
      throw new Error(`${match} is not declared by a Character entry`);
    }
    return actorLabels[actorId];
  });
  return replaced.replace(/\{(person_[1-9][0-9]*)\}/g, "$1");
}

export function h3VideoSize(megapixels: number, aspectRatio: AspectRatio): [number, number] {
  const [ratioWidth, ratioHeight] = H3_ASPECT_RATIOS[aspectRatio] ?? [16, 9];
  const scale = Math.sqrt((megapixels * 1024 * 1024) / (ratioWidth * ratioHeight));
  const width = Math.max(32, Math.round((ratioWidth * scale) / 32) * 32);
  const height = Math.max(32, Math.round((ratioHeight * scale) / 32) * 32);
  return [width, height];
}

export function h3VideoLength(durationSeconds: number): number {
  const frames = Math.max(5, Math.ceil(durationSeconds * H3_FPS));
  const remainder = (frames - 5) % 17;
  return remainder === 0 ? frames : frames + (17 - remainder);
}

export function h3ClipHasContent(clip: TimelineClip): boolean {
  return Boolean(
    h3PromptText(clip.content) || clip.reference !== null && clip.reference !== undefined || clip.cachedResult,
  );
}
