import React, { useCallback, useEffect, useState } from "react";
import { detectImportFormat, detectMediaKind, importFromBuffer } from "@larkspur/formats";
import { TopBar } from "./components/TopBar";
import { AssetsPanel, CastPanel, WorldPanel } from "./components/LibraryPanels";
import { TimelineStage } from "./components/TimelineStage";
import { InspectorPanel } from "./components/InspectorPanel";
import { AIStudioPanel, BundlePanel, CompiledPanel, McpPanel } from "./components/OutputPanels";
import { DockWorkspace } from "./layout/DockWorkspace";
import type { PanelId } from "./layout/dockTree";
import { useLayoutStore } from "./layout/useLayoutStore";
import { useProjectStore } from "./store/useProjectStore";
import { useI18n, type TranslationKey } from "./i18n/useI18nStore";

export const App: React.FC = () => {
  const { t, descriptor } = useI18n();
  const {
    project,
    statusMessage,
    filePath,
    activeTargetId,
    compileOutcome,
    loadSkills,
    undo,
    redo,
    togglePlayback,
    replaceProject,
    addAsset,
    setStatusMessage,
  } = useProjectStore();
  const { toggleMaximizePanel, focusedPanel, presetId, draggingPanel, focusOrOpenPanel } = useLayoutStore();
  const [fileDropActive, setFileDropActive] = useState(false);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable),
      );
      if (inEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (e.code === "Backquote" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleMaximizePanel();
        return;
      }
      if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        togglePlayback();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, toggleMaximizePanel, togglePlayback]);

  const handleWindowDragOver = (e: React.DragEvent) => {
    if (draggingPanel) return;
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      setFileDropActive(true);
    }
  };

  const handleWindowDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) {
      setFileDropActive(false);
    }
  };

  const handleWindowDrop = async (e: React.DragEvent) => {
    setFileDropActive(false);
    if (draggingPanel) return;
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length === 0) return;
    e.preventDefault();

    let addedMediaCount = 0;
    for (const file of files) {
      const mediaKind = detectMediaKind(file.name);
      if (mediaKind) {
        const diskPath = window.larkspur?.getPathForFile(file) || file.name;
        addAsset({ name: file.name, kind: mediaKind, path: diskPath });
        addedMediaCount += 1;
        continue;
      }

      const importFmt = detectImportFormat(file.name);
      if (importFmt) {
        const mergeSubtitles = importFmt === "srt" || importFmt === "vtt";
        try {
          const diskPath = window.larkspur?.getPathForFile(file);
          if (window.larkspur && diskPath) {
            const res = await window.larkspur.importPath({
              filePath: diskPath,
              currentProject: project,
              mergeSubtitles,
              fps: compileOutcome.compiled?.fps ?? 24,
            });
            replaceProject(res.project, res.filePath, res.note);
          } else {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const res = await importFromBuffer({
              filename: file.name,
              data: bytes,
              currentProject: project,
              mergeSubtitles,
              fps: compileOutcome.compiled?.fps ?? 24,
            });
            replaceProject(res.project, res.format === "larkspur-json" ? file.name : null, res.note);
          }
          return;
        } catch (err) {
          setStatusMessage(err instanceof Error ? err.message : String(err));
          return;
        }
      }
    }

    if (addedMediaCount > 0) {
      focusOrOpenPanel("assets");
      setStatusMessage(t("status.droppedMedia", { count: addedMediaCount }));
    } else {
      setStatusMessage(t("status.unsupportedDrop", { name: files[0].name }));
    }
  };

  const renderPanel = useCallback((panelId: PanelId) => {
    switch (panelId) {
      case "cast":
        return <CastPanel />;
      case "world":
        return <WorldPanel />;
      case "assets":
        return <AssetsPanel />;
      case "timeline":
        return <TimelineStage />;
      case "inspector":
        return <InspectorPanel />;
      case "compiled":
        return <CompiledPanel />;
      case "ai":
        return <AIStudioPanel />;
      case "mcp":
        return <McpPanel />;
      case "bundle":
        return <BundlePanel />;
    }
  }, []);

  const presetLabel = t(`preset.${presetId}.label` as TranslationKey);
  const focusedLabel = t(`panel.${focusedPanel}.short` as TranslationKey);

  return (
    <div
      className="studio-shell"
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={(e) => void handleWindowDrop(e)}
    >
      <TopBar />
      {descriptor.status === "placeholder" && (
        <div className="locale-placeholder-banner">
          {t("app.uiLangPlaceholderNote", { lang: descriptor.nativeName })}
        </div>
      )}
      <main className="workspace-main">
        <DockWorkspace renderPanel={renderPanel} />
      </main>
      <footer className="statusbar">
        <span>{statusMessage}</span>
        <span>
          {window.larkspur ? t("app.runtimeDesktop") : t("app.runtimeWeb")} ·{" "}
          {t("app.statusLayout", { preset: presetLabel })} · {t("app.statusActive", { panel: focusedLabel })} ·{" "}
          {t("app.statusTarget", { target: activeTargetId })}
          {filePath ? ` · ${filePath}` : ""} · {t("app.statusDropHint")}
        </span>
      </footer>

      {fileDropActive && (
        <div className="global-file-drop-overlay" onDragLeave={() => setFileDropActive(false)}>
          <div className="global-file-drop-card">
            <strong>{t("app.dropTitle")}</strong>
            <span className="muted">{t("app.dropDesc")}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
