import { create } from "zustand";
import {
  createCharacter,
  createClip,
  createDemoProject,
  createEmptyProject,
  createId,
  TargetRegistry,
  type CharacterEntry,
  type ClipKind,
  type CompiledJobBundle,
  type CompiledProjectResult,
  type MediaAsset,
  type MediaKind,
  type ModelTargetPlugin,
  type ProjectIR,
  type TimelineClip,
} from "@larkspur/ir";
import { minimaxH3Target } from "@larkspur/target-minimax-h3";
import { genericCinematicTarget } from "@larkspur/target-generic";
import {
  assembleProjectWithAI,
  BUILTIN_DEFAULT_SKILL,
  listProviderModels,
  type AIProviderConfig,
  type SkillDocument,
} from "@larkspur/ai";

export const targetRegistry = new TargetRegistry()
  .register(minimaxH3Target)
  .register(genericCinematicTarget);

export type SelectionState =
  | { kind: "target" }
  | { kind: "character"; id: string }
  | { kind: "style" }
  | { kind: "environment" }
  | { kind: "asset"; id: string }
  | { kind: "clip"; trackId: string; clipId: string };

export interface CompileOutcome {
  compiled: CompiledProjectResult | null;
  bundle: CompiledJobBundle | null;
  error: string | null;
}

const MAX_HISTORY = 50;
const AI_STORAGE_KEY = "larkspur.aiProvider.v1";

function loadSavedAIProvider(): AIProviderConfig {
  const fallback: AIProviderConfig = {
    style: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    apiKey: "",
    model: "gpt-4.1-mini",
    temperature: 0.3,
    maxOutputTokens: 4096,
    stream: true,
  };
  try {
    const raw = localStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<AIProviderConfig>) };
  } catch {
    return fallback;
  }
}

export function compileProjectSafe(project: ProjectIR, targetId: string): CompileOutcome {
  try {
    const target = targetRegistry.require(targetId);
    const compiled = target.compile(project);
    const bundle = target.exportBundle(project, compiled);
    return { compiled, bundle, error: null };
  } catch (err) {
    return {
      compiled: null,
      bundle: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

interface ProjectStoreState {
  project: ProjectIR;
  filePath: string | null;
  dirty: boolean;
  activeTargetId: string;
  selection: SelectionState;
  timelineZoom: number;
  playheadSeconds: number;
  isPlaying: boolean;
  statusMessage: string;
  past: ProjectIR[];
  future: ProjectIR[];
  compileOutcome: CompileOutcome;

  aiProvider: AIProviderConfig;
  aiModels: string[];
  skills: SkillDocument[];
  selectedSkillId: string;
  aiExtraInstruction: string;
  aiBusy: boolean;
  aiError: string | null;
  aiLastRawOutput: string;

  // Actions
  getActiveTarget: () => ModelTargetPlugin;
  setSelection: (selection: SelectionState) => void;
  setActiveTargetId: (targetId: string) => void;
  setTimelineZoom: (zoom: number) => void;
  setPlayheadSeconds: (seconds: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlayback: () => void;
  setStatusMessage: (msg: string) => void;

  pushHistorySnapshot: (snapshot?: ProjectIR) => void;
  mutateProject: (mutator: (draft: ProjectIR) => void, recordHistory?: boolean) => void;
  undo: () => void;
  redo: () => void;

  newBlankProject: () => void;
  loadDemoProject: () => void;
  replaceProject: (project: ProjectIR, filePath: string | null, status?: string) => void;
  markSaved: (filePath: string) => void;

  addCharacter: () => void;
  deleteCharacter: (charId: string) => void;
  addAsset: (asset: Omit<MediaAsset, "id">) => string;
  deleteAsset: (assetId: string) => void;
  addClip: (trackId: string, kind: ClipKind, startTime?: number, endTime?: number) => void;
  updateClip: (trackId: string, clipId: string, patch: Partial<TimelineClip>, recordHistory?: boolean) => void;
  deleteClip: (trackId: string, clipId: string) => void;
  updateTargetSetting: (key: string, value: unknown) => void;
  setSegmentOverride: (segmentIndex: number, prompt: string, source?: "manual" | "ai" | "mcp") => void;
  clearSegmentOverride: (segmentIndex: number) => void;

  updateAIProvider: (patch: Partial<AIProviderConfig>) => void;
  setSelectedSkillId: (skillId: string) => void;
  setAIExtraInstruction: (text: string) => void;
  loadSkills: () => Promise<void>;
  fetchAIModels: () => Promise<void>;
  runAIAssembly: () => Promise<void>;
}

const initialProject = createDemoProject();
const initialTargetId = initialProject.project.defaultTargetId;

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  project: initialProject,
  filePath: null,
  dirty: false,
  activeTargetId: initialTargetId,
  selection: { kind: "target" },
  timelineZoom: 96,
  playheadSeconds: 0,
  isPlaying: false,
  statusMessage: "Loaded demo project — drag panel tabs or splitters freely like Premiere Pro.",
  past: [],
  future: [],
  compileOutcome: compileProjectSafe(initialProject, initialTargetId),

  aiProvider: loadSavedAIProvider(),
  aiModels: [],
  skills: [BUILTIN_DEFAULT_SKILL],
  selectedSkillId: BUILTIN_DEFAULT_SKILL.id,
  aiExtraInstruction: "",
  aiBusy: false,
  aiError: null,
  aiLastRawOutput: "",

  getActiveTarget: () => targetRegistry.require(get().activeTargetId),

  setSelection: (selection) => set({ selection }),

  setActiveTargetId: (targetId) => {
    const { project } = get();
    const target = targetRegistry.require(targetId);
    const updatedProject: ProjectIR = {
      ...project,
      project: { ...project.project, defaultTargetId: target.id },
    };
    set({
      activeTargetId: target.id,
      project: updatedProject,
      compileOutcome: compileProjectSafe(updatedProject, target.id),
      statusMessage: `Switched target backend to ${target.name}.`,
    });
  },

  setTimelineZoom: (timelineZoom) => set({ timelineZoom: Math.min(320, Math.max(36, timelineZoom)) }),
  setPlayheadSeconds: (seconds) => {
    const duration = get().project.project.durationSeconds;
    set({ playheadSeconds: Math.max(0, Math.min(duration, Number(seconds.toFixed(3)))) });
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlayback: () => {
    const { isPlaying, playheadSeconds, project } = get();
    if (!isPlaying && playheadSeconds >= project.project.durationSeconds - 0.02) {
      set({ playheadSeconds: 0, isPlaying: true });
    } else {
      set({ isPlaying: !isPlaying });
    }
  },
  setStatusMessage: (statusMessage) => set({ statusMessage }),

  pushHistorySnapshot: (snapshot) => {
    const { past, project } = get();
    set({
      past: [...past.slice(-(MAX_HISTORY - 1)), structuredClone(snapshot ?? project)],
      future: [],
    });
  },

  mutateProject: (mutator, recordHistory = true) => {
    const { project, activeTargetId, past } = get();
    const draft = structuredClone(project);
    mutator(draft);
    const nextPast = recordHistory ? [...past.slice(-(MAX_HISTORY - 1)), project] : past;
    set({
      project: draft,
      dirty: true,
      past: nextPast,
      future: recordHistory ? [] : get().future,
      compileOutcome: compileProjectSafe(draft, activeTargetId),
    });
  },

  undo: () => {
    const { past, project, future, activeTargetId } = get();
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    set({
      project: previous,
      past: past.slice(0, -1),
      future: [project, ...future].slice(0, MAX_HISTORY),
      dirty: true,
      compileOutcome: compileProjectSafe(previous, activeTargetId),
      statusMessage: "Undid last edit.",
    });
  },

  redo: () => {
    const { past, project, future, activeTargetId } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({
      project: next,
      past: [...past, project].slice(-MAX_HISTORY),
      future: future.slice(1),
      dirty: true,
      compileOutcome: compileProjectSafe(next, activeTargetId),
      statusMessage: "Redid edit.",
    });
  },

  newBlankProject: () => {
    const fresh = createEmptyProject();
    set({
      project: fresh,
      filePath: null,
      dirty: false,
      activeTargetId: fresh.project.defaultTargetId,
      selection: { kind: "target" },
      past: [],
      future: [],
      compileOutcome: compileProjectSafe(fresh, fresh.project.defaultTargetId),
      statusMessage: "Created blank Larkspur project.",
    });
  },

  loadDemoProject: () => {
    const demo = createDemoProject();
    set({
      project: demo,
      filePath: null,
      dirty: false,
      activeTargetId: demo.project.defaultTargetId,
      selection: { kind: "target" },
      past: [],
      future: [],
      compileOutcome: compileProjectSafe(demo, demo.project.defaultTargetId),
      statusMessage: "Loaded Rain Overpass demo project.",
    });
  },

  replaceProject: (project, filePath, status) => {
    const targetId = targetRegistry.has(project.project.defaultTargetId)
      ? project.project.defaultTargetId
      : "minimax-h3";
    set({
      project,
      filePath,
      dirty: false,
      activeTargetId: targetId,
      selection: { kind: "target" },
      past: [],
      future: [],
      compileOutcome: compileProjectSafe(project, targetId),
      statusMessage: status ?? `Loaded project "${project.project.name}".`,
    });
  },

  markSaved: (filePath) =>
    set({
      filePath,
      dirty: false,
      statusMessage: `Saved project to ${filePath}`,
    }),

  addCharacter: () => {
    let createdChar: CharacterEntry | null = null;
    get().mutateProject((draft) => {
      const used = new Set(draft.characters.map((c) => Number(c.actorId.replace("actor_", ""))).filter(Number.isFinite));
      let nextNum = 1;
      while (used.has(nextNum)) nextNum += 1;
      createdChar = createCharacter(nextNum, { id: createId("char") });
      draft.characters.push(createdChar);
      const insertAt = draft.tracks.filter((t) => t.type === "actor").length;
      draft.tracks.splice(insertAt, 0, {
        id: `track_${createdChar.id}`,
        name: `${createdChar.card.name} (${createdChar.actorId})`,
        type: "actor",
        ownerId: createdChar.id,
        clips: [],
      });
    });
    if (createdChar) {
      set({ selection: { kind: "character", id: (createdChar as CharacterEntry).id } });
    }
  },

  deleteCharacter: (charId) => {
    if (get().project.characters.length <= 1) {
      set({ statusMessage: "At least one character must remain in the project." });
      return;
    }
    get().mutateProject((draft) => {
      draft.characters = draft.characters.filter((c) => c.id !== charId);
      draft.tracks = draft.tracks.filter((t) => !(t.type === "actor" && t.ownerId === charId));
      for (const track of draft.tracks) {
        for (const clip of track.clips) {
          if (clip.targetActorId === charId) clip.targetActorId = null;
        }
      }
    });
    set({ selection: { kind: "target" } });
  },

  addAsset: (assetInput) => {
    const id = createId("asset");
    get().mutateProject((draft) => {
      draft.assets.push({ id, ...assetInput });
    });
    set({ selection: { kind: "asset", id }, statusMessage: `Added asset "${assetInput.name}".` });
    return id;
  },

  deleteAsset: (assetId) => {
    get().mutateProject((draft) => {
      draft.assets = draft.assets.filter((a) => a.id !== assetId);
      for (const char of draft.characters) {
        if (char.referenceAssetId === assetId) char.referenceAssetId = null;
      }
      if (draft.style.referenceAssetId === assetId) draft.style.referenceAssetId = null;
      if (draft.environment.referenceAssetId === assetId) draft.environment.referenceAssetId = null;
      for (const track of draft.tracks) {
        for (const clip of track.clips) {
          if (clip.reference?.assetId === assetId) clip.reference = null;
          if (clip.cachedResult?.assetId === assetId) clip.cachedResult = null;
        }
      }
    });
    set({ selection: { kind: "target" } });
  },

  addClip: (trackId, kind, startTime, endTime) => {
    let createdClipId = "";
    get().mutateProject((draft) => {
      const track = draft.tracks.find((t) => t.id === trackId);
      if (!track) return;
      const duration = draft.project.durationSeconds;
      const sameKindClips = kind === "audio" ? [] : track.clips.filter((c) => c.kind === kind);
      const lastEnd = sameKindClips.reduce((max, c) => Math.max(max, c.endTime), 0);
      const start = startTime ?? (lastEnd < duration - 0.3 ? Number(lastEnd.toFixed(2)) : 0);
      const end = endTime ?? Number(Math.min(duration, Math.max(start + 0.5, start + 2.5)).toFixed(2));
      const clip = createClip(kind, start, end, {
        content:
          kind === "speech"
            ? "New line of dialogue"
            : kind === "camera"
              ? "Slow push-in medium shot"
              : kind === "lighting"
                ? "Soft rim light shifts warmer"
                : kind === "environment"
                  ? "Wind ripples through the background"
                  : kind === "audio"
                    ? "Subtle room tone"
                    : "Performs a deliberate gesture",
      });
      track.clips.push(clip);
      createdClipId = clip.id;
    });
    if (createdClipId) {
      set({ selection: { kind: "clip", trackId, clipId: createdClipId } });
    }
  },

  updateClip: (trackId, clipId, patch, recordHistory = true) => {
    get().mutateProject((draft) => {
      const track = draft.tracks.find((t) => t.id === trackId);
      const clip = track?.clips.find((c) => c.id === clipId);
      if (!clip) return;
      Object.assign(clip, patch);
    }, recordHistory);
  },

  deleteClip: (trackId, clipId) => {
    get().mutateProject((draft) => {
      const track = draft.tracks.find((t) => t.id === trackId);
      if (!track) return;
      track.clips = track.clips.filter((c) => c.id !== clipId);
    });
    set({ selection: { kind: "target" } });
  },

  updateTargetSetting: (key, value) => {
    const targetId = get().activeTargetId;
    get().mutateProject((draft) => {
      draft.targetSettings[targetId] ||= {};
      draft.targetSettings[targetId][key] = value;
    });
  },

  setSegmentOverride: (segmentIndex, prompt, source = "manual") => {
    const targetId = get().activeTargetId;
    const sourceHash = get().compileOutcome.compiled?.sourceHash;
    get().mutateProject((draft) => {
      draft.promptOverrides[targetId] ||= {};
      draft.promptOverrides[targetId][segmentIndex] = {
        prompt,
        sourceHash,
        updatedAt: new Date().toISOString(),
        source,
      };
    });
  },

  clearSegmentOverride: (segmentIndex) => {
    const targetId = get().activeTargetId;
    get().mutateProject((draft) => {
      if (draft.promptOverrides[targetId]) {
        delete draft.promptOverrides[targetId][segmentIndex];
      }
    });
  },

  updateAIProvider: (patch) => {
    const next = { ...get().aiProvider, ...patch };
    try {
      localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    set({ aiProvider: next });
  },

  setSelectedSkillId: (selectedSkillId) => set({ selectedSkillId }),
  setAIExtraInstruction: (aiExtraInstruction) => set({ aiExtraInstruction }),

  loadSkills: async () => {
    if (!window.larkspur) return;
    try {
      const skills = await window.larkspur.listSkills();
      if (skills.length > 0) {
        set({
          skills,
          selectedSkillId: skills.find((s) => s.id !== BUILTIN_DEFAULT_SKILL.id)?.id ?? skills[0].id,
        });
      }
    } catch {
      // keep builtin skill
    }
  },

  fetchAIModels: async () => {
    const { aiProvider } = get();
    set({ aiBusy: true, aiError: null });
    try {
      const models = window.larkspur
        ? await window.larkspur.listAIModels({
            style: aiProvider.style,
            baseUrl: aiProvider.baseUrl,
            apiKey: aiProvider.apiKey,
          })
        : await listProviderModels(aiProvider.style, aiProvider.baseUrl, aiProvider.apiKey);
      set({
        aiModels: models,
        aiBusy: false,
        statusMessage: `Loaded ${models.length} models from AI provider.`,
      });
    } catch (err) {
      set({
        aiBusy: false,
        aiError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  runAIAssembly: async () => {
    const { project, activeTargetId, aiProvider, skills, selectedSkillId, aiExtraInstruction, compileOutcome } = get();
    if (!compileOutcome.compiled) {
      set({ aiError: "Fix project validation errors before running AI assembly." });
      return;
    }
    const skill = skills.find((s) => s.id === selectedSkillId) ?? BUILTIN_DEFAULT_SKILL;
    set({ aiBusy: true, aiError: null, statusMessage: "Running AI prompt assembly..." });
    try {
      const result = window.larkspur
        ? await window.larkspur.runAIAssembly({
            project,
            targetId: activeTargetId,
            provider: aiProvider,
            skillContent: skill.content,
            extraInstruction: aiExtraInstruction,
          })
        : await assembleProjectWithAI({
            project,
            target: targetRegistry.require(activeTargetId),
            compiled: compileOutcome.compiled,
            provider: aiProvider,
            skillContent: skill.content,
            extraInstruction: aiExtraInstruction,
          });

      get().mutateProject((draft) => {
        draft.promptOverrides[activeTargetId] ||= {};
        const now = new Date().toISOString();
        for (const [idxStr, prompt] of Object.entries(result.overrides)) {
          draft.promptOverrides[activeTargetId][Number(idxStr)] = {
            prompt,
            sourceHash: result.sourceHash,
            updatedAt: now,
            source: "ai",
          };
        }
      });

      set({
        aiBusy: false,
        aiLastRawOutput: result.rawText,
        statusMessage: `AI assembly applied to ${result.appliedSegments.length} segment(s) (${result.fallbackSegments.length} kept native).`,
      });
    } catch (err) {
      set({
        aiBusy: false,
        aiError: err instanceof Error ? err.message : String(err),
        statusMessage: "AI assembly failed — see AI Studio tab for details.",
      });
    }
  },
}));
