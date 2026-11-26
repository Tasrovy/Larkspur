import { describe, expect, it } from "vitest";
import { createDemoProject } from "@larkspur/ir";
import { genericCinematicTarget } from "@larkspur/target-generic";

describe("@larkspur/target-generic", () => {
  it("compiles the exact same ProjectIR into narrative, storyboard markdown, and structured JSON", () => {
    const project = createDemoProject();

    const narrative = genericCinematicTarget.compile(project, {
      fps: 16,
      maxSegmentSeconds: 4,
      outputFormat: "narrative",
    });
    expect(narrative.fps).toBe(16);
    expect(narrative.segments).toHaveLength(2);
    expect(narrative.segments[0].nativePrompt).toContain("Lin");
    expect(narrative.segments[0].nativePrompt).not.toContain("{actor_1}");

    const markdown = genericCinematicTarget.compile(project, {
      maxSegmentSeconds: 8,
      outputFormat: "storyboard-markdown",
    });
    expect(markdown.segments).toHaveLength(1);
    expect(markdown.segments[0].nativePrompt).toContain("### Shot 1");
    expect(markdown.segments[0].nativePrompt).toContain("**Style**");

    const structured = genericCinematicTarget.compile(project, {
      maxSegmentSeconds: 8,
      outputFormat: "structured-json",
    });
    const parsed = JSON.parse(structured.segments[0].nativePrompt) as { cast: unknown[]; beats: unknown[] };
    expect(parsed.cast).toHaveLength(2);
    expect(parsed.beats.length).toBeGreaterThan(3);
  });
});
