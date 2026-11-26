import type { CompiledSegment, ModelTargetPlugin, PromptValidationResult } from "@larkspur/ir";
import {
  H3_CAPABILITIES,
  H3_DEFAULT_SETTINGS,
  H3_SETTINGS_SCHEMA,
  H3_TARGET_ID,
} from "./capabilities.js";
import { compileMiniMaxH3Project, exportMiniMaxH3Bundle, validateH3PromptOverride } from "./compiler.js";

export const minimaxH3Target: ModelTargetPlugin = {
  id: H3_TARGET_ID,
  name: "MiniMax H3",
  vendor: "MiniMax",
  description:
    "Ref2VA / FL2VA / I2VA / L2VA / T2VA compiler with 24 FPS 17k+5 frame alignment, multi-segment latent prefix locking, and six-section validation.",
  capabilities: H3_CAPABILITIES,
  defaultSettings: { ...H3_DEFAULT_SETTINGS },
  settingsSchema: H3_SETTINGS_SCHEMA,
  compile: compileMiniMaxH3Project,
  validateOverride(segment: CompiledSegment, candidatePrompt: string): PromptValidationResult {
    if (segment.mode !== "Ref2VA") {
      return candidatePrompt.trim()
        ? { valid: true, errors: [] }
        : { valid: false, errors: ["Override prompt cannot be empty"] };
    }
    return validateH3PromptOverride(segment.nativePrompt, candidatePrompt);
  },
  exportBundle: exportMiniMaxH3Bundle,
};

export * from "./capabilities.js";
export * from "./utils.js";
export * from "./planner.js";
export * from "./compiler.js";
