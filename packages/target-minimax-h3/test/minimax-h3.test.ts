import { describe, expect, it } from "vitest";
import { createDemoProject } from "@larkspur/ir";
import {
  h3PromptText,
  h3SegmentFramePlan,
  h3VideoLength,
  h3VideoSize,
  minimaxH3Target,
  validateH3PromptOverride,
} from "@larkspur/target-minimax-h3";

describe("@larkspur/target-minimax-h3", () => {
  it("computes 32-aligned dimensions and 17k+5 frame lengths accurately", () => {
    const [w, h] = h3VideoSize(0.98, "16:9");
    expect(w % 32).toBe(0);
    expect(h % 32).toBe(0);
    expect(w).toBeGreaterThan(h);

    expect(h3VideoLength(0.2)).toBe(5);
    expect(h3VideoLength(1.0)).toBe(39); // ceil(24)=24 -> next 17k+5 is 39
    expect(h3VideoLength(4.0)).toBe(107); // ceil(96)=96 -> 5 + 6*17 = 107
  });

  it("filters legacy ComfyUI placeholder defaults", () => {
    expect(h3PromptText("Live-action cinematic realism.")).toBe("");
    expect(h3PromptText("The movement is physically natural and controlled")).toBe("");
    expect(h3PromptText("Anamorphic 35mm neo-noir cinematography")).toBe(
      "Anamorphic 35mm neo-noir cinematography",
    );
  });

  it("plans latent context lock windows from (5, 22, 39, 56)", () => {
    const plan = h3SegmentFramePlan(1, 4, 8, 1.0, 96, "full");
    expect(plan.requestedFrames).toBe(96);
    expect(plan.lockedFrames).toBe(22); // round(1.0*24)=24 -> largest window <= 24 is 22
    expect(plan.generationFrames).toBe(124); // 96+22=118 -> next 17k+5 is 5 + 7*17 = 124
    expect(plan.trailingFrames).toBe(6);

    const freshCut = h3SegmentFramePlan(1, 4, 8, 1.0, 96, "off");
    expect(freshCut.lockedFrames).toBe(0);
  });

  it("compiles two-segment Ref2VA project with six sections, macros bound, and continuity lock", () => {
    const project = createDemoProject();
    const compiled = minimaxH3Target.compile(project);

    expect(compiled.targetId).toBe("minimax-h3");
    expect(compiled.fps).toBe(24);
    expect(compiled.segments).toHaveLength(2);
    expect(compiled.segments[0].plan.lockedFrames).toBe(0);
    expect(compiled.segments[1].plan.lockedFrames).toBe(5); // 0.8s*24=19 -> window 5
    expect(compiled.sourceHash).toMatch(/^[0-9a-f]{64}$/);

    for (const seg of compiled.segments) {
      expect(seg.nativePrompt).toContain("subject_definitions:");
      expect(seg.nativePrompt).toContain("summary:");
      expect(seg.nativePrompt).toContain("retention_analysis:");
      expect(seg.nativePrompt).toContain("detailed_description:");
      expect(seg.nativePrompt).toContain("[Shot 1]");
      expect(seg.nativePrompt).toContain("overall_soundscape:");
      expect(seg.nativePrompt).toContain("non_diegetic_music:");
      expect(seg.nativePrompt).not.toMatch(/\{actor_\d+\}/);
      expect(seg.nativePrompt).toContain("Lin");
      expect(seg.nativePrompt).toContain("Kai");
    }

    expect(compiled.segments[1].nativePrompt).toContain("video continuation + reference generation");
    expect(compiled.segments[1].nativePrompt).toContain("<d>[English] You brought the manifest?</d>");
  });

  it("supports Chinese compilation and FL modes (T2VA / I2VA / FL2VA)", () => {
    const project = createDemoProject();
    project.project.promptLanguage = "zh";
    const zhCompiled = minimaxH3Target.compile(project);
    expect(zhCompiled.segments[0].nativePrompt).toContain("目标视频");
    expect(zhCompiled.segments[1].nativePrompt).toContain("视频续写 + 参考生成");

    const flCompiled = minimaxH3Target.compile(project, {
      promptFormat: "FL",
      firstFrameAssetId: "asset_lin_ref",
      lastFrameAssetId: "asset_kai_ref",
    });
    expect(flCompiled.mode).toBe("FL2VA");
    expect(flCompiled.segments[0].nativePrompt).toContain("integrated_multimodal_description:");
  });

  it("validates Ref2VA overrides strictly and exports ComfyUI-ready .larkjob bundle", () => {
    const project = createDemoProject();
    const compiled = minimaxH3Target.compile(project);
    const seg0 = compiled.segments[0];

    expect(validateH3PromptOverride(seg0.nativePrompt, seg0.nativePrompt).valid).toBe(true);
    const bad = validateH3PromptOverride(seg0.nativePrompt, seg0.nativePrompt.replace("<Picture 1>", "<Picture 9>"));
    expect(bad.valid).toBe(false);

    const bundle = minimaxH3Target.exportBundle(project, compiled);
    expect(bundle.format).toBe("larkspur-compiled-job");
    expect(bundle.segments).toHaveLength(2);
    expect(bundle.runnerHints.comfyui).toMatchObject({
      compatibleExtension: "ComfyUI-Minimax-H3-Prompt-Builder",
      source_hash: compiled.sourceHash,
    });
  });
});
