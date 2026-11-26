import React, { useEffect } from "react";
import { TopBar } from "./components/TopBar";
import { LeftSidebar } from "./components/LeftSidebar";
import { TimelineStage } from "./components/TimelineStage";
import { InspectorPanel } from "./components/InspectorPanel";
import { WorkbenchPanel } from "./components/WorkbenchPanel";
import { useProjectStore } from "./store/useProjectStore";

export const App: React.FC = () => {
  const { statusMessage, filePath, activeTargetId, loadSkills, undo, redo } = useProjectStore();

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  return (
    <div className="studio-shell">
      <TopBar />
      <main className="workspace-grid">
        <LeftSidebar />
        <div className="center-column">
          <TimelineStage />
          <WorkbenchPanel />
        </div>
        <InspectorPanel />
      </main>
      <footer className="statusbar">
        <span>{statusMessage}</span>
        <span>
          {window.larkspur ? "Electron Desktop" : "Web Preview"} · Target: {activeTargetId}
          {filePath ? ` · ${filePath}` : ""}
        </span>
      </footer>
    </div>
  );
};

export default App;
