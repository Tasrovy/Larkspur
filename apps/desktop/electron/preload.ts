import { contextBridge, ipcRenderer, webUtils } from "electron";

contextBridge.exposeInMainWorld("larkspur", {
  isDesktop: true,
  openProject: (options?: { currentProject?: unknown; mergeSubtitles?: boolean; fps?: number }) =>
    ipcRenderer.invoke("larkspur:open-project", options),
  importPath: (payload: { filePath: string; currentProject?: unknown; mergeSubtitles?: boolean; fps?: number }) =>
    ipcRenderer.invoke("larkspur:import-path", payload),
  saveProject: (project: unknown, filePath?: string | null) =>
    ipcRenderer.invoke("larkspur:save-project", { project, filePath }),
  exportFormat: (payload: {
    format: string;
    project: unknown;
    compiled?: unknown;
    bundle?: unknown;
    projectFilePath?: string | null;
  }) => ipcRenderer.invoke("larkspur:export-format", payload),
  exportBundle: (bundle: unknown, suggestedName?: string) =>
    ipcRenderer.invoke("larkspur:export-bundle", { bundle, suggestedName }),
  pickMedia: (kind: "image" | "video" | "audio") => ipcRenderer.invoke("larkspur:pick-media", kind),
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
  listSkills: () => ipcRenderer.invoke("larkspur:list-skills"),
  listAIModels: (payload: { style: string; baseUrl: string; apiKey: string }) =>
    ipcRenderer.invoke("larkspur:ai-list-models", payload),
  runAIAssembly: (payload: {
    project: unknown;
    targetId: string;
    provider: unknown;
    skillContent?: string;
    extraInstruction?: string;
  }) => ipcRenderer.invoke("larkspur:ai-assemble", payload),
  getMcpConfig: (projectPath?: string | null) => ipcRenderer.invoke("larkspur:get-mcp-config", projectPath),
});
