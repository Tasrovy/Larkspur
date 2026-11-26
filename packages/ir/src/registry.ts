import type { ModelTargetPlugin } from "./types.js";

export class TargetRegistry {
  private readonly targets = new Map<string, ModelTargetPlugin>();

  register(target: ModelTargetPlugin): this {
    this.targets.set(target.id, target);
    return this;
  }

  get(id: string): ModelTargetPlugin | undefined {
    return this.targets.get(id);
  }

  require(id: string): ModelTargetPlugin {
    const target = this.targets.get(id);
    if (!target) {
      const available = [...this.targets.keys()].join(", ") || "(none)";
      throw new Error(`Unknown video target "${id}". Registered targets: ${available}`);
    }
    return target;
  }

  list(): ModelTargetPlugin[] {
    return [...this.targets.values()];
  }

  has(id: string): boolean {
    return this.targets.has(id);
  }
}
