import React, { useCallback, useEffect } from "react";
import { TopBar } from "./components/TopBar";
import { AssetsPanel, CastPanel, WorldPanel } from "./components/LibraryPanels";
import { TimelineStage } from "./components/TimelineStage";
import { InspectorPanel } from "./components/InspectorPanel";
import { AIStudioPanel, BundlePanel, CompiledPanel, McpPanel } from "./components/OutputPanels";
import { DockWorkspace } from "./layout/DockWorkspace";
import type { PanelId } from "./layout/dockTree";
import { useLayoutStore } from "./layout/useLayoutStore";
import { useProjectStore } from "./store/useProjectStore";

export const App: React.FC = () => {
  const { statusMessage, filePath, activeTargetId, loadSkills, undo, redo, togglePlayback } =
    useProjectStore();
  const { toggleMaximizePanel, focusedPanel, presetId } = useLayoutStore();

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

  return (
    <div className="studio-shell">
      <TopBar />
      <main className="workspace-main">
        <DockWorkspace renderPanel={renderPanel} />
      </main>
      <footer className="statusbar">
        <span>{statusMessage}</span>
        <span>
          {window.larkspur ? "Electron Desktop" : "Web Preview"} · Layout: {presetId} · Active: {focusedPanel} ·
          Target: {activeTargetId}
          {filePath ? ` · ${filePath}` : ""} · Press ` to maximize · Space to play
        </span>
      </footer>
    </div>
  );
};

export default App;
