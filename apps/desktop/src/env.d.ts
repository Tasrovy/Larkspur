/// <reference types="vite/client" />
import type { CompiledJobBundle, CompiledProjectResult, MediaKind, ProjectIR } from "@larkspur/ir";
import type { ExportFormatId, ImportFormatId } from "@larkspur/formats";
import type { AIAssemblyResult, AIProviderConfig, AIProviderStyle, SkillDocument } from "@larkspur/ai";

export interface McpConfigPayload {
  cliPath: string;
  cliExists: boolean;
  projectPath: string | null;
  configJson: string;
}

export interface OpenedProjectPayload {
  filePath: string | null;
  project: ProjectIR;
  format: ImportFormatId;
  note: string;
}

export interface LarkspurDesktopBridge {
  isDesktop: true;
  openProject(options?: {
    currentProject?: ProjectIR;
    mergeSubtitles?: boolean;
    fps?: number;
  }): Promise<OpenedProjectPayload | null>;
  importPath(payload: {
    filePath: string;
    currentProject?: ProjectIR;
    mergeSubtitles?: boolean;
    fps?: number;
  }): Promise<OpenedProjectPayload>;
  saveProject(project: ProjectIR, filePath?: string | null): Promise<{ filePath: string } | null>;
  exportFormat(payload: {
    format: ExportFormatId;
    project: ProjectIR;
    compiled?: CompiledProjectResult | null;
    bundle?: CompiledJobBundle | null;
    projectFilePath?: string | null;
  }): Promise<{ filePath: string; format: ExportFormatId } | null>;
  exportBundle(bundle: CompiledJobBundle, suggestedName?: string): Promise<{ filePath: string } | null>;
  pickMedia(kind: MediaKind): Promise<{ name: string; path: string } | null>;
  getPathForFile(file: File): string;
  listSkills(): Promise<SkillDocument[]>;
  listAIModels(payload: { style: AIProviderStyle; baseUrl: string; apiKey: string }): Promise<string[]>;
  runAIAssembly(payload: {
    project: ProjectIR;
    targetId: string;
    provider: AIProviderConfig;
    skillContent?: string;
    extraInstruction?: string;
  }): Promise<AIAssemblyResult>;
  getMcpConfig(projectPath?: string | null): Promise<McpConfigPayload>;
}

declare global {
  interface Window {
    larkspur?: LarkspurDesktopBridge;
  }
}

export {};
