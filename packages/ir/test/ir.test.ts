import { describe, expect, it } from "vitest";
import {
  assertValidProjectIR,
  createDemoProject,
  createEmptyProject,
  importLegacyH3Project,
  loadProjectFromUnknownJson,
  TargetRegistry,
  validateProjectIR,
} from "@larkspur/ir";
import { minimaxH3Target } from "@larkspur/target-minimax-h3";
import { genericCinematicTarget } from "@larkspur/target-generic";

describe("@larkspur/ir", () => {
  it("validates demo and empty projects cleanly", () => {
    expect(validateProjectIR(createDemoProject()).filter((i) => i.severity === "error")).toHaveLength(0);
    expect(validateProjectIR(createEmptyProject()).filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("rejects undeclared actor macros and overlapping clips", () => {
    const project = createDemoProject();
    project.tracks[0].clips[0].content = "{actor_99} walks into frame";
    expect(() => assertValidProjectIR(project)).toThrow(/Undeclared actor macro \{actor_99\}/);

    const overlapping = createDemoProject();
    overlapping.tracks[0].clips.push({
      ...overlapping.tracks[0].clips[0],
      id: "clip_overlap",
      startTime: 2,
      endTime: 5,
    });
    expect(() => assertValidProjectIR(overlapping)).toThrow(/Timeline conflict/);
  });

  it("imports legacy ComfyUI minimax-h3-director-project v1 files", () => {
    const legacy = {
      format: "minimax-h3-director-project",
      version: 1,
      project: { id: "legacy_1", name: "Bridge Walk", duration_seconds: 5, prompt_language: "中文" },
      assets: [{ id: "img_1", kind: "image", path: "characters/lin.png" }],
      characters: [
        {
          id: "c1",
          card: { name: "林岚", description: "短发风衣女孩" },
          instance: { actor_id: "actor_1" },
          reference_asset: "img_1",
        },
      ],
      style: { card: { style: "写实电影质感" }, reference_asset: null },
      environment: { card: { name: "天桥", location: "雨夜天桥" }, instance: {}, reference_asset: null },
      tracks: [
        {
          id: "t1",
          type: "actor",
          owner: "c1",
          clips: [
            {
              id: "clip_1",
              type: "action",
              fields: { action_type: "body", start_time: 0, end_time: 5, action: "{actor_1}向前走去" },
            },
          ],
        },
      ],
      extensions: { generation_job: { megapixels: 1.0, aspect_ratio: "16:9", continuity_seconds: 0.9 } },
    };

    const imported = importLegacyH3Project(legacy);
    expect(imported.format).toBe("larkspur-director-project");
    expect(imported.project.promptLanguage).toBe("zh");
    expect(imported.characters[0].actorId).toBe("actor_1");
    expect(imported.characters[0].referenceAssetId).toBe("img_1");
    expect(imported.targetSettings["minimax-h3"]?.continuitySeconds).toBe(0.9);
    expect(validateProjectIR(imported).filter((i) => i.severity === "error")).toHaveLength(0);

    const viaAuto = loadProjectFromUnknownJson(legacy);
    expect(viaAuto.project.name).toBe("Bridge Walk");
  });

  it("registers and resolves multiple targets via TargetRegistry", () => {
    const registry = new TargetRegistry().register(minimaxH3Target).register(genericCinematicTarget);
    expect(registry.list().map((t) => t.id)).toEqual(["minimax-h3", "generic-cinematic"]);
    expect(registry.require("minimax-h3").name).toBe("MiniMax H3");
    expect(() => registry.require("unknown-model")).toThrow(/Unknown video target/);
  });
});
