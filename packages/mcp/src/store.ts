import fs from "node:fs";
import path from "node:path";
import {
  assertValidProjectIR,
  createDemoProject,
  loadProjectFromUnknownJson,
  TargetRegistry,
  type ProjectIR,
} from "@larkspur/ir";
import { importFromBuffer } from "@larkspur/formats";
import { minimaxH3Target } from "@larkspur/target-minimax-h3";
import { genericCinematicTarget } from "@larkspur/target-generic";
import { loadSkillsFromDirectories } from "@larkspur/ai/node";
import type { SkillDocument } from "@larkspur/ai";

export function createDefaultTargetRegistry(): TargetRegistry {
  return new TargetRegistry().register(minimaxH3Target).register(genericCinematicTarget);
}

export interface ProjectWorkspaceOptions {
  projectPath?: string;
  initialProject?: ProjectIR;
  skillDirectories?: string[];
  registry?: TargetRegistry;
}

export class ProjectWorkspace {
  public projectPath: string | null;
  public project: ProjectIR;
  public readonly registry: TargetRegistry;
  public readonly skillDirectories: string[];

  constructor(options: ProjectWorkspaceOptions = {}) {
    this.registry = options.registry ?? createDefaultTargetRegistry();
    this.skillDirectories = options.skillDirectories ?? [];
    this.projectPath = options.projectPath ? path.resolve(options.projectPath) : null;

    if (options.initialProject) {
      this.project = structuredClone(options.initialProject);
    } else if (
      this.projectPath &&
      fs.existsSync(this.projectPath) &&
      this.projectPath.toLowerCase().endsWith(".json")
    ) {
      this.project = this.readSyncJsonFallback(this.projectPath);
    } else {
      this.project = createDemoProject();
    }
  }

  private readSyncJsonFallback(filePath: string): ProjectIR {
    const raw = fs.readFileSync(filePath, "utf8");
    return loadProjectFromUnknownJson(JSON.parse(raw));
  }

  async loadFromFile(
    filePath: string,
    options?: { mergeSubtitles?: boolean; fps?: number },
  ): Promise<{ project: ProjectIR; format: string; note: string }> {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Project file does not exist: ${resolved}`);
    }
    const bytes = new Uint8Array(fs.readFileSync(resolved));
    const res = await importFromBuffer({
      filename: resolved,
      data: bytes,
      currentProject: this.project,
      mergeSubtitles: options?.mergeSubtitles,
      fps: options?.fps,
    });
    this.project = res.project;
    if (res.format === "larkspur-json") {
      this.projectPath = resolved;
    }
    return { project: this.project, format: res.format, note: res.note };
  }

  updateProject(mutator: (draft: ProjectIR) => void): ProjectIR {
    const draft = structuredClone(this.project);
    mutator(draft);
    assertValidProjectIR(draft);
    this.project = draft;
    this.saveIfBound();
    return this.project;
  }

  save(targetPath?: string): string {
    const outPath = targetPath ? path.resolve(targetPath) : this.projectPath;
    if (!outPath) {
      throw new Error("No project path is bound to this MCP workspace");
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(this.project, null, 2), "utf8");
    this.projectPath = outPath;
    return outPath;
  }

  saveIfBound(): void {
    if (this.projectPath && this.projectPath.toLowerCase().endsWith(".larkspur.json")) {
      this.save(this.projectPath);
    }
  }

  listSkills(): SkillDocument[] {
    return loadSkillsFromDirectories(this.skillDirectories);
  }
}
