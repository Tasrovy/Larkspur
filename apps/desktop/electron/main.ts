import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, nativeImage } from "electron";
import {
  TargetRegistry,
  type CompiledJobBundle,
  type CompiledProjectResult,
  type MediaKind,
  type ProjectIR,
} from "@larkspur/ir";
import {
  AUDIO_EXTENSIONS,
  EXPORT_FORMAT_CATALOG,
  exportToFormat,
  IMAGE_EXTENSIONS,
  importFromBuffer,
  VIDEO_EXTENSIONS,
  type EmbeddedAssetInput,
  type ExportFormatId,
  type ImportFormatId,
} from "@larkspur/formats";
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

function resolveDesktopIconPath(): string | null {
  const resourcesDir = path.resolve(__dirname, "../resources");
  const candidates =
    process.platform === "win32"
      ? ["icon.ico", "icon-256.png", "icon.png"]
      : ["icon-256.png", "icon.png", "icon.ico"];
  for (const name of candidates) {
    const fullPath = path.join(resourcesDir, name);
    if (fs.existsSync(fullPath)) return fullPath;
  }
  return null;
}

function loadDesktopIcon() {
  const iconPath = resolveDesktopIconPath();
  if (!iconPath) return undefined;
  const img = nativeImage.createFromPath(iconPath);
  return img.isEmpty() ? undefined : img;
}

function createWindow(): BrowserWindow {
  const desktopIcon = loadDesktopIcon();
  const win = new BrowserWindow({
    width: 1520,
    height: 940,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: "#0b0e14",
    title: "Larkspur — 视频提示词编排工作室",
    icon: desktopIcon,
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

function resolveDiskAssetPath(assetPath: string, projectFilePath?: string | null): string | null {
  if (!assetPath) return null;
  if (path.isAbsolute(assetPath) && fs.existsSync(assetPath)) return assetPath;
  if (projectFilePath) {
    const candidate = path.resolve(path.dirname(projectFilePath), assetPath);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function collectEmbeddedAssetsForArchive(
  project: ProjectIR,
  projectFilePath?: string | null,
): EmbeddedAssetInput[] {
  const embedded: EmbeddedAssetInput[] = [];
  for (const asset of project.assets) {
    const diskPath = resolveDiskAssetPath(asset.path, projectFilePath);
    if (!diskPath) continue;
    try {
      const data = new Uint8Array(fs.readFileSync(diskPath));
      const safeFile = path.basename(diskPath).replace(/[^a-zA-Z0-9._-]+/g, "_");
      embedded.push({
        assetId: asset.id,
        archivePath: `assets/${asset.kind}s/${asset.id}_${safeFile}`,
        data,
      });
    } catch {
      // skip unreadable external asset
    }
  }
  return embedded;
}

async function importDiskFile(
  filePath: string,
  options?: { currentProject?: ProjectIR; mergeSubtitles?: boolean; fps?: number },
): Promise<{ filePath: string | null; project: ProjectIR; format: ImportFormatId; note: string }> {
  const bytes = new Uint8Array(fs.readFileSync(filePath));
  const result = await importFromBuffer({
    filename: filePath,
    data: bytes,
    currentProject: options?.currentProject,
    mergeSubtitles: options?.mergeSubtitles,
    fps: options?.fps,
  });

  // Extract embedded media from .larkspur / .h3proj archives to a sibling directory so local paths work cleanly
  if (result.embeddedFiles && result.embeddedFiles.size > 0) {
    const base = path.basename(filePath, path.extname(filePath));
    const extractRoot = path.join(path.dirname(filePath), `${base}_assets`);
    const extractedMap = new Map<string, string>();
    for (const [entryPath, data] of result.embeddedFiles.entries()) {
      const target = path.resolve(extractRoot, entryPath);
      if (!target.startsWith(extractRoot)) continue;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
      extractedMap.set(entryPath, target);
    }
    for (const asset of result.project.assets) {
      const norm = asset.path.replace(/\\/g, "/").replace(/^\/+/, "");
      const extracted = extractedMap.get(norm);
      if (extracted) {
        asset.path = extracted;
      }
    }
  }

  const boundPath =
    result.format === "larkspur-json" ? filePath : null;
  return {
    filePath: boundPath,
    project: result.project,
    format: result.format,
    note: result.note,
  };
}

function registerIpcHandlers(): void {
  ipcMain.handle(
    "larkspur:open-project",
    async (
      _event,
      options?: { currentProject?: ProjectIR; mergeSubtitles?: boolean; fps?: number },
    ) => {
      const result = await dialog.showOpenDialog({
        title: "Open / Import Project, Subtitle, Screenplay, or NLE Timeline",
        properties: ["openFile"],
        filters: [
          {
            name: "All Supported Formats",
            extensions: [
              "larkspur",
              "json",
              "h3proj",
              "yaml",
              "yml",
              "srt",
              "vtt",
              "fountain",
              "edl",
              "otio",
            ],
          },
          { name: "Larkspur & MiniMax H3 Projects", extensions: ["larkspur", "json", "h3proj", "yaml", "yml"] },
          { name: "Subtitles & Screenplays", extensions: ["srt", "vtt", "fountain"] },
          { name: "NLE Timelines (EDL / OTIO)", extensions: ["edl", "otio"] },
          { name: "All Files", extensions: ["*"] },
        ],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return importDiskFile(result.filePaths[0], options);
    },
  );

  ipcMain.handle(
    "larkspur:import-path",
    async (
      _event,
      payload: { filePath: string; currentProject?: ProjectIR; mergeSubtitles?: boolean; fps?: number },
    ) => {
      return importDiskFile(payload.filePath, {
        currentProject: payload.currentProject,
        mergeSubtitles: payload.mergeSubtitles,
        fps: payload.fps,
      });
    },
  );

  ipcMain.handle(
    "larkspur:save-project",
    async (_event, payload: { project: ProjectIR; filePath?: string | null }) => {
      let targetPath = payload.filePath ?? null;
      if (!targetPath || !targetPath.toLowerCase().endsWith(".larkspur.json")) {
        const defaultName = `${(payload.project.project.name || "project").replace(/[^a-zA-Z0-9_-]+/g, "_")}.larkspur.json`;
        const saveResult = await dialog.showSaveDialog({
          title: "Save Larkspur Project",
          defaultPath: defaultName,
          filters: [
            { name: "Larkspur Project JSON", extensions: ["larkspur.json", "json"] },
            { name: "Larkspur Portable Archive (.larkspur)", extensions: ["larkspur"] },
            { name: "YAML Project (.yaml)", extensions: ["yaml", "yml"] },
          ],
        });
        if (saveResult.canceled || !saveResult.filePath) return null;
        targetPath = saveResult.filePath;
      }

      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const lower = targetPath.toLowerCase();
      if (lower.endsWith(".larkspur")) {
        const embedded = collectEmbeddedAssetsForArchive(payload.project, payload.filePath);
        const exported = await exportToFormat({
          format: "larkspur-archive",
          project: payload.project,
          embeddedAssets: embedded,
        });
        fs.writeFileSync(targetPath, exported.data);
      } else if (lower.endsWith(".yaml") || lower.endsWith(".yml")) {
        const exported = await exportToFormat({ format: "yaml", project: payload.project });
        fs.writeFileSync(targetPath, exported.data, "utf8");
      } else {
        fs.writeFileSync(targetPath, JSON.stringify(payload.project, null, 2), "utf8");
      }
      return { filePath: targetPath };
    },
  );

  ipcMain.handle(
    "larkspur:export-format",
    async (
      _event,
      payload: {
        format: ExportFormatId;
        project: ProjectIR;
        compiled?: CompiledProjectResult | null;
        bundle?: CompiledJobBundle | null;
        projectFilePath?: string | null;
      },
    ) => {
      const descriptor = EXPORT_FORMAT_CATALOG.find((item) => item.id === payload.format);
      const embedded =
        payload.format === "larkspur-archive"
          ? collectEmbeddedAssetsForArchive(payload.project, payload.projectFilePath)
          : [];
      const exported = await exportToFormat({
        format: payload.format,
        project: payload.project,
        compiled: payload.compiled,
        bundle: payload.bundle,
        embeddedAssets: embedded,
      });

      const safeName = (payload.project.project.name || "larkspur_export").replace(/[^a-zA-Z0-9_-]+/g, "_");
      const saveResult = await dialog.showSaveDialog({
        title: `Export ${descriptor?.label ?? payload.format}`,
        defaultPath: `${safeName}.${exported.extension}`,
        filters: [
          {
            name: descriptor?.label ?? payload.format,
            extensions: descriptor?.extensions ?? [exported.extension],
          },
          { name: "All Files", extensions: ["*"] },
        ],
      });
      if (saveResult.canceled || !saveResult.filePath) return null;

      fs.mkdirSync(path.dirname(saveResult.filePath), { recursive: true });
      if (typeof exported.data === "string") {
        fs.writeFileSync(saveResult.filePath, exported.data, "utf8");
      } else {
        fs.writeFileSync(saveResult.filePath, exported.data);
      }
      return { filePath: saveResult.filePath, format: payload.format };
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
      image: [...IMAGE_EXTENSIONS],
      video: [...VIDEO_EXTENSIONS],
      audio: [...AUDIO_EXTENSIONS],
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
  if (process.platform === "win32") {
    app.setAppUserModelId("com.larkspur.studio");
  }
  if (process.platform === "darwin") {
    const dockIcon = loadDesktopIcon();
    if (dockIcon) app.dock?.setIcon(dockIcon);
  }
  registerIpcHandlers();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
