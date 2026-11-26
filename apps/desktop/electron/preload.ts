import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("larkspur", {
  isDesktop: true,
  openProject: () => ipcRenderer.invoke("larkspur:open-project"),
  saveProject: (project: unknown, filePath?: string | null) =>
    ipcRenderer.invoke("larkspur:save-project", { project, filePath }),
  exportBundle: (bundle: unknown, suggestedName?: string) =>
    ipcRenderer.invoke("larkspur:export-bundle", { bundle, suggestedName }),
  pickMedia: (kind: "image" | "video" | "audio") => ipcRenderer.invoke("larkspur:pick-media", kind),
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
