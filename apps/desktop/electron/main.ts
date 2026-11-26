import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import {
  loadProjectFromUnknownJson,
  TargetRegistry,
  type CompiledJobBundle,
  type MediaKind,
  type ProjectIR,
} from "@larkspur/ir";
import { minimaxH3Target } from "@larkspur/target-minimax-h3";
import { genericCinematicTarget } from "@larkspur/target-generic";
import {
  assembleProjectWithAI,
  listProviderModels,
  type AIProviderConfig,
  type AIProviderStyle,
} from "@larkspur/ai";
import { loadSkillsFromDirectories } from "@larkspur/ai/node";

const registry = new TargetRegistry().register(minimaxH3Target).register(genericCinematicTarget);

function resolveRepoRoot(): string {
  return path.resolve(__dirname, "../../..");
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1520,
    height: 940,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: "#0d1017",
    title: "Larkspur — Video Prompt Studio",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.LARKSPUR_DEV_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, "../dist/index.html"));
  }
  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle("larkspur:open-project", async () => {
    const result = await dialog.showOpenDialog({
      title: "Open Larkspur or Legacy MiniMax H3 Project",
      properties: ["openFile"],
      filters: [
        { name: "Larkspur & H3 Projects", extensions: ["json", "larkspur"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const raw = fs.readFileSync(filePath, "utf8");
    const project = loadProjectFromUnknownJson(JSON.parse(raw));
    return { filePath, project };
  });

  ipcMain.handle(
    "larkspur:save-project",
    async (_event, payload: { project: ProjectIR; filePath?: string | null }) => {
      let targetPath = payload.filePath ?? null;
      if (!targetPath || !targetPath.toLowerCase().endsWith(".larkspur.json")) {
        const defaultName = `${(payload.project.project.name || "project").replace(/[^a-zA-Z0-9_-]+/g, "_")}.larkspur.json`;
        const saveResult = await dialog.showSaveDialog({
          title: "Save Larkspur Project",
          defaultPath: defaultName,
          filters: [{ name: "Larkspur Project", extensions: ["larkspur.json", "json"] }],
        });
        if (saveResult.canceled || !saveResult.filePath) return null;
        targetPath = saveResult.filePath;
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, JSON.stringify(payload.project, null, 2), "utf8");
      return { filePath: targetPath };
    },
  );

  ipcMain.handle(
    "larkspur:export-bundle",
    async (_event, payload: { bundle: CompiledJobBundle; suggestedName?: string }) => {
      const safeName = (payload.suggestedName || payload.bundle.projectName || "larkspur_job").replace(
        /[^a-zA-Z0-9_-]+/g,
        "_",
      );
      const saveResult = await dialog.showSaveDialog({
        title: "Export Compiled Job Bundle (.larkjob.json)",
        defaultPath: `${safeName}.${payload.bundle.targetId}.larkjob.json`,
        filters: [{ name: "Larkspur Compiled Job", extensions: ["larkjob.json", "json"] }],
      });
      if (saveResult.canceled || !saveResult.filePath) return null;
      fs.mkdirSync(path.dirname(saveResult.filePath), { recursive: true });
      fs.writeFileSync(saveResult.filePath, JSON.stringify(payload.bundle, null, 2), "utf8");
      return { filePath: saveResult.filePath };
    },
  );

  ipcMain.handle("larkspur:pick-media", async (_event, kind: MediaKind) => {
    const extMap: Record<MediaKind, string[]> = {
      image: ["png", "jpg", "jpeg", "webp"],
      video: ["mp4", "mov", "webm", "mkv"],
      audio: ["wav", "mp3", "flac", "ogg", "m4a"],
    };
    const result = await dialog.showOpenDialog({
      title: `Select ${kind} media asset`,
      properties: ["openFile"],
      filters: [
        { name: `${kind.toUpperCase()} Files`, extensions: extMap[kind] ?? ["*"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const selected = result.filePaths[0];
    return { name: path.basename(selected), path: selected };
  });

  ipcMain.handle("larkspur:list-skills", async () => {
    const repoSkills = path.join(resolveRepoRoot(), "skills");
    const userSkills = path.join(app.getPath("userData"), "skills");
    return loadSkillsFromDirectories([userSkills, repoSkills]);
  });

  ipcMain.handle(
    "larkspur:ai-list-models",
    async (_event, payload: { style: AIProviderStyle; baseUrl: string; apiKey: string }) => {
      return listProviderModels(payload.style, payload.baseUrl, payload.apiKey);
    },
  );

  ipcMain.handle(
    "larkspur:ai-assemble",
    async (
      _event,
      payload: {
        project: ProjectIR;
        targetId: string;
        provider: AIProviderConfig;
        skillContent?: string;
        extraInstruction?: string;
      },
    ) => {
      const target = registry.require(payload.targetId);
      const compiled = target.compile(payload.project);
      return assembleProjectWithAI({
        project: payload.project,
        target,
        compiled,
        provider: payload.provider,
        skillContent: payload.skillContent,
        extraInstruction: payload.extraInstruction,
      });
    },
  );

  ipcMain.handle("larkspur:get-mcp-config", async (_event, projectPath?: string | null) => {
    const cliPath = path.join(resolveRepoRoot(), "packages", "mcp", "dist", "cli.js");
    const args = projectPath ? [cliPath, "--project", projectPath] : [cliPath];
    const mcpServersConfig = {
      mcpServers: {
        larkspur: {
          command: "node",
          args,
        },
      },
    };
    return {
      cliPath,
      cliExists: fs.existsSync(cliPath),
      projectPath: projectPath ?? null,
      configJson: JSON.stringify(mcpServersConfig, null, 2),
    };
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
