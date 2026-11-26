import {
  LARKSPUR_PROJECT_FORMAT,
  LARKSPUR_PROJECT_VERSION,
  type CharacterEntry,
  type ClipKind,
  type ProjectIR,
  type TimelineClip,
  type TimelineTrack,
} from "./types.js";

let counter = 1;

export function createId(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}`;
}

export function createCharacter(index: number, overrides?: Partial<CharacterEntry>): CharacterEntry {
  const actorId = `actor_${index}`;
  return {
    id: overrides?.id ?? `char_${index}`,
    actorId: overrides?.actorId ?? actorId,
    card: {
      name: `Character ${index}`,
      description: "",
      preservation: "Preserve identity and fixed appearance throughout the video.",
      defaultPosition: "",
      defaultPose: "",
      defaultEmotion: "",
      defaultAppearance: "",
      characterStyle: "",
      stylePriority: "global",
      referenceUsage: "Preserve identity and fixed appearance throughout the video.",
      ...(overrides?.card ?? {}),
    },
    instance: {
      positionOverride: "",
      poseOverride: "",
      emotionOverride: "",
      appearanceOverride: "",
      ...(overrides?.instance ?? {}),
    },
    referenceAssetId: overrides?.referenceAssetId ?? null,
  };
}

export function createClip(
  kind: ClipKind,
  startTime: number,
  endTime: number,
  overrides?: Partial<TimelineClip>,
): TimelineClip {
  return {
    id: overrides?.id ?? createId("clip"),
    kind,
    startTime,
    endTime,
    content: "",
    quality: "",
    result: "",
    targetActorId: null,
    speech:
      kind === "speech"
        ? {
            language: "English",
            variant: "",
            accent: "",
            pronunciation: "",
            delivery: "",
            speechType: "on-screen",
          }
        : null,
    audioType: kind === "audio" ? "ambient" : undefined,
    continuityMode: "full",
    reference: null,
    cachedResult: null,
    ...overrides,
  };
}

export function createEmptyProject(name = "Untitled Larkspur Project"): ProjectIR {
  const char1 = createCharacter(1, {
    id: "char_1",
    actorId: "actor_1",
    card: {
      name: "Lin",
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

  const tracks: TimelineTrack[] = [
    { id: "track_actor_1", name: "Lin (actor_1)", type: "actor", ownerId: char1.id, clips: [] },
    { id: "track_camera", name: "Camera", type: "camera", ownerId: null, clips: [] },
    { id: "track_lighting", name: "Lighting", type: "lighting", ownerId: null, clips: [] },
    { id: "track_environment", name: "Environment", type: "environment", ownerId: null, clips: [] },
    { id: "track_audio", name: "Audio", type: "audio", ownerId: null, clips: [] },
  ];

  return {
    format: LARKSPUR_PROJECT_FORMAT,
    version: LARKSPUR_PROJECT_VERSION,
    project: {
      id: createId("proj"),
      name,
      description: "",
      durationSeconds: 5,
      aspectRatio: "16:9",
      promptLanguage: "en",
      defaultTargetId: "minimax-h3",
    },
    assets: [],
    characters: [char1],
    style: {
      style: "",
      rendering: "",
      colorPalette: "",
      texture: "",
      referenceAssetId: null,
      referenceUsage: "Use the picture for visual style only without copying subject identity.",
    },
    environment: {
      card: {
        name: "Main Location",
        location: "",
        defaultTimeWeather: "",
        defaultBackground: "",
        defaultAtmosphere: "",
        preservation: "Preserve the defined environment appearance and spatial layout.",
        referenceUsage: "Use the picture for location and spatial layout only.",
      },
      instance: {
        locationOverride: "",
        timeWeatherOverride: "",
        backgroundOverride: "",
        atmosphereOverride: "",
      },
      referenceAssetId: null,
    },
    tracks,
    targetSettings: {},
    promptOverrides: {},
  };
}

export function createDemoProject(): ProjectIR {
  const char1 = createCharacter(1, {
    id: "char_lin",
    actorId: "actor_1",
    referenceAssetId: "asset_lin_ref",
    card: {
      name: "Lin",
      description: "young woman with shoulder-length jet-black hair wearing a tailored charcoal trench coat",
      preservation: "Preserve identity and fixed appearance throughout the video.",
      defaultPosition: "standing near the rain-wet glass railing on the left side of the footbridge",
      defaultPose: "resting one hand lightly on the railing",
      defaultEmotion: "calm and observant",
      defaultAppearance: "coat shoulders lightly damp from drizzle",
      characterStyle: "",
      stylePriority: "global",
      referenceUsage: "Preserve identity and fixed appearance throughout the video.",
    },
  });

  const char2 = createCharacter(2, {
    id: "char_kai",
    actorId: "actor_2",
    referenceAssetId: "asset_kai_ref",
    card: {
      name: "Kai",
      description: "tall man in his late twenties wearing an olive canvas jacket and carrying a leather satchel",
      preservation: "Preserve identity and fixed appearance throughout the video.",
      defaultPosition: "approaching along the center of the overpass",
      defaultPose: "walking at a measured pace",
      defaultEmotion: "focused",
      defaultAppearance: "",
      characterStyle: "",
      stylePriority: "global",
      referenceUsage: "Preserve identity and fixed appearance throughout the video.",
    },
  });

  return {
    format: LARKSPUR_PROJECT_FORMAT,
    version: LARKSPUR_PROJECT_VERSION,
    project: {
      id: "proj_rain_overpass_demo",
      name: "Rain Overpass Encounter",
      description: "Two-segment atmospheric cyberpunk drizzle encounter demonstrating multi-actor macros, continuity, and multi-target compilation.",
      durationSeconds: 8,
      aspectRatio: "16:9",
      promptLanguage: "en",
      defaultTargetId: "minimax-h3",
    },
    assets: [
      {
        id: "asset_lin_ref",
        name: "lin_portrait.png",
        kind: "image",
        path: "assets/characters/lin_portrait.png",
        notes: "Primary character identity sheet for Lin",
      },
      {
        id: "asset_kai_ref",
        name: "kai_portrait.png",
        kind: "image",
        path: "assets/characters/kai_portrait.png",
        notes: "Primary character identity sheet for Kai",
      },
      {
        id: "asset_env_ref",
        name: "overpass_night.png",
        kind: "image",
        path: "assets/environments/overpass_night.png",
        notes: "Rain-slick elevated glass walkway at twilight",
      },
    ],
    characters: [char1, char2],
    style: {
      style: "Anamorphic 35mm neo-noir cinematography",
      rendering: "grounded physical lighting with subtle film halation around neon reflections",
      colorPalette: "deep slate blue shadows contrasted with warm sodium amber and muted magenta signage",
      texture: "fine organic 35mm grain",
      referenceAssetId: null,
      referenceUsage: "Use the picture for visual style only without copying subject identity.",
    },
    environment: {
      card: {
        name: "Glass Overpass",
        location: "an elevated pedestrian glass overpass spanning an eight-lane night avenue",
        defaultTimeWeather: "late twilight with steady fine drizzle",
        defaultBackground: "blurred headlights and distant holographic billboards glowing through mist",
        defaultAtmosphere: "quiet urban solitude",
        preservation: "Preserve the defined environment appearance and spatial layout.",
        referenceUsage: "Use the picture for location and spatial layout only.",
      },
      instance: {
        locationOverride: "",
        timeWeatherOverride: "late twilight with steady drizzle beading on the glass panels",
        backgroundOverride: "",
        atmosphereOverride: "quiet tension",
      },
      referenceAssetId: "asset_env_ref",
    },
    tracks: [
      {
        id: "track_char_lin",
        name: "Lin (actor_1)",
        type: "actor",
        ownerId: char1.id,
        clips: [
          createClip("body", 0, 4, {
            id: "clip_lin_turn",
            content: "{actor_1} turns slowly away from the railing as footsteps approach",
            quality: "unhurried weight shift with realistic coat cloth inertia",
            result: "{actor_1} faces down the walkway toward {actor_2}",
            targetActorId: char2.id,
          }),
          createClip("speech", 4, 8, {
            id: "clip_lin_line",
            content: "You brought the manifest?",
            continuityMode: "full",
            speech: {
              language: "English",
              variant: "",
              accent: "",
              pronunciation: "",
              delivery: "in a low, steady voice",
              speechType: "on-screen",
            },
          }),
          createClip("body", 4, 8, {
            id: "clip_lin_step",
            content: "{actor_1} steps forward into the amber light and holds out her open palm",
            quality: "measured posture",
            result: "{actor_1} waits with hand extended toward {actor_2}",
            targetActorId: char2.id,
            continuityMode: "full",
          }),
        ],
      },
      {
        id: "track_char_kai",
        name: "Kai (actor_2)",
        type: "actor",
        ownerId: char2.id,
        clips: [
          createClip("body", 0, 4, {
            id: "clip_kai_walk",
            content: "{actor_2} walks steadily along the wet walkway toward {actor_1}",
            quality: "natural stride",
            result: "{actor_2} stops two paces in front of {actor_1}",
            targetActorId: char1.id,
          }),
          createClip("body", 4, 8, {
            id: "clip_kai_handover",
            content: "{actor_2} unclasps the satchel and draws out a sealed silver drive",
            quality: "deliberate finger movement",
            result: "{actor_2} holds the drive between them",
            continuityMode: "full",
          }),
        ],
      },
      {
        id: "track_camera",
        name: "Camera",
        type: "camera",
        ownerId: null,
        clips: [
          createClip("camera", 0, 4, {
            id: "clip_cam_1",
            content: "A medium-wide tracking shot glides laterally along the glass railing, framing {actor_1} in the foreground and {actor_2} approaching in depth",
            quality: "smooth steadicam glide with shallow anamorphic depth of field",
            result: "The frame settles into an over-the-shoulder two-shot",
          }),
          createClip("camera", 4, 8, {
            id: "clip_cam_2",
            content: "The camera pushes gently into a tight two-shot favoring {actor_1}'s eyes and the silver drive",
            quality: "subtle handheld micro-breathing",
          }),
        ],
      },
      {
        id: "track_lighting",
        name: "Lighting",
        type: "lighting",
        ownerId: null,
        clips: [
          createClip("lighting", 0, 8, {
            id: "clip_light_1",
            content: "Cool cyan sky bounce outlines their silhouettes while overhead amber streetlamps carve warm rim highlights across wet coats",
          }),
        ],
      },
      {
        id: "track_environment",
        name: "Environment",
        type: "environment",
        ownerId: null,
        clips: [],
      },
      {
        id: "track_audio",
        name: "Audio",
        type: "audio",
        ownerId: null,
        clips: [
          createClip("audio", 0, 8, {
            id: "clip_audio_rain",
            audioType: "ambient",
            content: "Steady rain pattering on overhead glass and distant wet tire hiss from the avenue below",
          }),
          createClip("audio", 0, 8, {
            id: "clip_audio_score",
            audioType: "music",
            content: "Minimal analog synth drone with faint sub-bass pulse",
          }),
        ],
      },
    ],
    targetSettings: {
      "minimax-h3": {
        promptFormat: "Ref",
        megapixels: 0.98,
        continuitySeconds: 0.8,
        seed: 42,
        scheduler: "simple",
        steps: 30,
        denoise: 1.0,
        refImageSize: "match",
        emptySections: "自动补全",
      },
      "generic-cinematic": {
        fps: 24,
        maxSegmentSeconds: 8,
        outputFormat: "narrative",
        includeAudioNotes: true,
      },
    },
    promptOverrides: {},
  };
}
