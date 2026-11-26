import type { CompiledJobBundle, MediaKind, ProjectIR } from "@larkspur/ir";
import type { AIAssemblyResult, AIProviderConfig, AIProviderStyle, SkillDocument } from "@larkspur/ai";

export interface McpConfigPayload {
  cliPath: string;
  cliExists: boolean;
  projectPath: string | null;
  configJson: string;
}

export interface LarkspurDesktopBridge {
  isDesktop: true;
  openProject(): Promise<{ filePath: string; project: ProjectIR } | null>;
  saveProject(project: ProjectIR, filePath?: string | null): Promise<{ filePath: string } | null>;
  exportBundle(bundle: CompiledJobBundle, suggestedName?: string): Promise<{ filePath: string } | null>;
  pickMedia(kind: MediaKind): Promise<{ name: string; path: string } | null>;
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
