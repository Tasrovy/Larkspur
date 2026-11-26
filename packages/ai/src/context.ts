import type { CompiledProjectResult, ModelTargetPlugin, ProjectIR } from "@larkspur/ir";
import type { AIProjectContext, ParsedAIAssembly } from "./types.js";

export function buildAIProjectContext(
  project: ProjectIR,
  target: ModelTargetPlugin,
  compiled: CompiledProjectResult,
): AIProjectContext {
  return {
    schema: "larkspur-ai-context-v1",
    sourceHash: compiled.sourceHash,
    target: {
      id: target.id,
      name: target.name,
      vendor: target.vendor,
      mode: compiled.mode,
      width: compiled.width,
      height: compiled.height,
      fps: compiled.fps,
      capabilities: target.capabilities,
    },
    semanticContract: {
      character_card: "Identity and fixed appearance only; never convert into a timed action.",
      character_instance: "Initial state fallback only; overridden whenever an active timeline clip exists.",
      environment: "Location, weather, background, and atmosphere only; never an actor.",
      style: "Global visual rendering treatment only; never import subjects or actions from a style image.",
      timeline_clip: "Owns the time-local director instruction for its exact interval.",
      reference_media: "Each bound image/video/audio is authoritative only for its declared semantic role.",
    },
    project: {
      meta: project.project,
      characters: project.characters,
      style: project.style,
      environment: project.environment,
      assets: project.assets,
      tracks: project.tracks,
    },
    segments: compiled.segments.map((seg) => ({
      segmentIndex: seg.plan.segmentIndex,
      startSeconds: seg.plan.startSeconds,
      endSeconds: seg.plan.endSeconds,
      startFrame: seg.plan.startFrame,
      endFrame: seg.plan.endFrame,
      visibleFrames: seg.plan.requestedFrames,
      lockedFrames: seg.plan.lockedFrames,
      generationFrames: seg.plan.generationFrames,
      trailingFrames: seg.plan.trailingFrames,
      contextMode: seg.plan.contextMode,
      references: seg.references,
      nativePrompt: seg.nativePrompt,
      metadata: seg.metadata,
    })),
    responseContract: {
      hashHeader: `LARKSPUR_SOURCE_HASH: ${compiled.sourceHash}`,
      segmentBeginMarker: "<<<LARKSPUR_SEGMENT_{index}_BEGIN>>>",
      segmentEndMarker: "<<<LARKSPUR_SEGMENT_{index}_END>>>",
      fallbackToken: "__LARKSPUR_NATIVE_FALLBACK__",
      requiredSections: target.capabilities.requiredPromptSections,
    },
  };
}

export function buildAIAssemblyRequest(
  context: AIProjectContext,
  extraInstruction = "",
): string {
  const parts = [
    `Assemble polished, model-ready video prompts for target "${context.target.name}" (${context.target.id}, mode=${context.target.mode}).`,
    "Do NOT alter segment count, segment indices, frame plans, continuity locks, or immutable media labels.",
    "Return ONLY the following marked document (no surrounding markdown prose):",
    "",
    `LARKSPUR_SOURCE_HASH: ${context.sourceHash}`,
    ...context.segments.flatMap((seg) => [
      `<<<LARKSPUR_SEGMENT_${seg.segmentIndex}_BEGIN>>>`,
      `<complete assembled prompt for segment ${seg.segmentIndex}>`,
      `<<<LARKSPUR_SEGMENT_${seg.segmentIndex}_END>>>`,
    ]),
    "",
    "If any segment is already optimal, you may put __LARKSPUR_NATIVE_FALLBACK__ inside its block.",
  ];

  if (extraInstruction.trim()) {
    parts.push("", "Additional Director Instructions:", extraInstruction.trim());
  }

  parts.push("", "Structured Larkspur Project Context (JSON):", JSON.stringify(context, null, 2));
  return parts.join("\n");
}

export function parseAIAssemblyResponse(
  rawResponse: string,
  compiled: CompiledProjectResult,
  target: ModelTargetPlugin,
): ParsedAIAssembly {
  let text = rawResponse.trim();
  if (!text) {
    throw new Error("AI assembly response is empty");
  }
  if (text.startsWith("```") && text.endsWith("```")) {
    const lines = text.split(/\r?\n/);
    text = lines.slice(1, -1).join("\n").trim();
  }

  const hashMatch = text.match(/^(?:LARKSPUR_SOURCE_HASH|H3_REVIEW_SOURCE_HASH):\s*([0-9a-f]{64})\s*$/m);
  if (!hashMatch) {
    throw new Error("AI response is missing LARKSPUR_SOURCE_HASH (or H3_REVIEW_SOURCE_HASH)");
  }
  if (hashMatch[1] !== compiled.sourceHash) {
    throw new Error(
      `AI assembly response is stale: expected hash ${compiled.sourceHash.slice(0, 12)}, got ${hashMatch[1].slice(0, 12)}`,
    );
  }

  const blockPattern =
    /<<<(?:LARKSPUR|H3)_SEGMENT_(\d+)_BEGIN>>>\s*\r?\n([\s\S]*?)\r?\n<<<(?:LARKSPUR|H3)_SEGMENT_\1_END>>>/g;

  const overrides: Record<number, string> = {};
  const appliedSegments: number[] = [];
  const fallbackSegments: number[] = [];
  const warnings: string[] = [];
  const seen = new Set<number>();

  for (const match of text.matchAll(blockPattern)) {
    const index = Number(match[1]);
    if (!Number.isInteger(index) || index < 0 || index >= compiled.segments.length) {
      throw new Error(`AI assembly returned out-of-range segment index ${index}`);
    }
    if (seen.has(index)) {
      throw new Error(`AI assembly returned duplicate segment index ${index}`);
    }
    seen.add(index);
    const content = match[2].trim();
    if (!content) {
      throw new Error(`AI assembly segment ${index + 1} is empty`);
    }
    if (content === "__LARKSPUR_NATIVE_FALLBACK__" || content === "__H3_NATIVE_FALLBACK__") {
      fallbackSegments.push(index);
      continue;
    }
    if (target.validateOverride) {
      const check = target.validateOverride(compiled.segments[index], content);
      if (!check.valid) {
        throw new Error(`Segment ${index + 1} failed ${target.name} validation: ${check.errors.join("; ")}`);
      }
    }
    overrides[index] = content;
    appliedSegments.push(index);
  }

  const missing: number[] = [];
  for (let i = 0; i < compiled.segments.length; i += 1) {
    if (!seen.has(i)) missing.push(i + 1);
  }
  if (missing.length > 0) {
    throw new Error(`AI assembly response is missing segment(s): ${missing.join(", ")}`);
  }

  return {
    sourceHash: compiled.sourceHash,
    overrides,
    appliedSegments,
    fallbackSegments,
    warnings,
  };
}
