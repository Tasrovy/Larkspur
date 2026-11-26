import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  Wand2,
} from "lucide-react";
import { loadProjectFromUnknownJson, type AspectRatio, type PromptLanguage } from "@larkspur/ir";
import { targetRegistry, useProjectStore } from "../store/useProjectStore";
import {
  ALL_PANEL_IDS,
  collectOpenPanels,
  PANEL_CATALOG,
  WORKSPACE_PRESETS,
} from "../layout/dockTree";
import { useLayoutStore } from "../layout/useLayoutStore";

const ASPECT_OPTIONS: AspectRatio[] = ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"];

export const TopBar: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const {
    project,
    filePath,
    dirty,
    activeTargetId,
    past,
    future,
    compileOutcome,
    setActiveTargetId,
    mutateProject,
    undo,
    redo,
    newBlankProject,
    loadDemoProject,
    replaceProject,
    markSaved,
    setStatusMessage,
    setSelection,
  } = useProjectStore();

  const { root, presetId, applyPreset, resetLayout, togglePanel, focusOrOpenPanel } = useLayoutStore();
  const openPanels = collectOpenPanels(root);
  const targets = targetRegistry.list();

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  const handleOpen = async () => {
    if (window.larkspur) {
      try {
        const res = await window.larkspur.openProject();
        if (res) replaceProject(res.project, res.filePath, `Opened ${res.filePath}`);
      } catch (err) {
        setStatusMessage(`Open failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleBrowserFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = loadProjectFromUnknownJson(JSON.parse(text));
      replaceProject(loaded, file.name, `Imported ${file.name}`);
    } catch (err) {
      setStatusMessage(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSave = async () => {
    if (window.larkspur) {
      try {
        const res = await window.larkspur.saveProject(project, filePath);
        if (res) markSaved(res.filePath);
      } catch (err) {
        setStatusMessage(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(project.project.name || "project").replace(/[^a-zA-Z0-9_-]+/g, "_")}.larkspur.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage("Downloaded .larkspur.json project file.");
  };

  const handleExportBundle = async () => {
    if (!compileOutcome.bundle) {
      setStatusMessage("Cannot export: resolve validation errors first.");
      return;
    }
    if (window.larkspur) {
      try {
        const res = await window.larkspur.exportBundle(compileOutcome.bundle, project.project.name);
        if (res) setStatusMessage(`Exported compiled bundle to ${res.filePath}`);
      } catch (err) {
        setStatusMessage(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    const blob = new Blob([JSON.stringify(compileOutcome.bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(project.project.name || "larkspur").replace(/[^a-zA-Z0-9_-]+/g, "_")}.${activeTargetId}.larkjob.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage("Downloaded compiled .larkjob.json bundle.");
  };

  return (
    <header className="topbar">
      <div className="topbar-group">
        <div className="brand" title="Larkspur — Model-Agnostic Video Prompt Studio">
          <Sparkles size={15} />
          <span>Larkspur</span>
        </div>

        <input
          type="text"
          className="project-name-input"
          value={project.project.name}
          onChange={(e) =>
            mutateProject((draft) => {
              draft.project.name = e.target.value;
            }, false)
          }
          placeholder="Project name"
        />
        {dirty && <span className="badge amber">Unsaved</span>}

        <select
          className="target-select"
          value={activeTargetId}
          onChange={(e) => {
            setActiveTargetId(e.target.value);
            setSelection({ kind: "target" });
            focusOrOpenPanel("inspector");
          }}
          title="Active Video Model Compilation Target"
        >
          {targets.map((target) => (
            <option key={target.id} value={target.id}>
              Target: {target.name}
            </option>
          ))}
        </select>

        <div className="workspace-pill-bar" title="Switch Premiere-style Workspace Layout">
          {WORKSPACE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              className={`workspace-pill ${presetId === preset.id ? "active" : ""}`}
              onClick={() => {
                applyPreset(preset.id);
                setStatusMessage(`Switched workspace layout to "${preset.label}".`);
              }}
              title={preset.description}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="topbar-group">
        <div ref={menuRef} className="popover-anchor">
          <button onClick={() => setMenuOpen((v) => !v)} title="Show / Hide Panels & Reset Layout">
            <LayoutGrid size={13} />
            Panels
          </button>
          {menuOpen && (
            <div className="popover-menu">
              <div className="popover-header">
                <span>Toggle Panels</span>
                <button
                  className="ghost"
                  style={{ padding: "2px 6px", fontSize: 11 }}
                  onClick={() => {
                    resetLayout();
                    setStatusMessage("Reset current workspace layout.");
                  }}
                >
                  <RotateCcw size={11} /> Reset
                </button>
              </div>
              {ALL_PANEL_IDS.map((panelId) => {
                const isOpen = openPanels.has(panelId);
                return (
                  <button
                    key={panelId}
                    className="popover-item"
                    onClick={() => togglePanel(panelId)}
                  >
                    <span className="popover-check">{isOpen ? <Check size={12} /> : null}</span>
                    <span>{PANEL_CATALOG[panelId].title}</span>
                  </button>
                );
              })}
              <div className="popover-footer">
                Drag any tab to split or stack · Press <code>`</code> to maximize active panel
              </div>
            </div>
          )}
        </div>

        <input
          type="number"
          className="compact-input"
          min={0.5}
          max={60}
          step={0.5}
          value={project.project.durationSeconds}
          title="Project Duration (seconds)"
          onChange={(e) => {
            const val = Math.max(0.5, Math.min(60, Number(e.target.value) || 5));
            mutateProject((draft) => {
              draft.project.durationSeconds = val;
            });
          }}
        />
        <span className="muted" style={{ fontSize: 11, marginLeft: -4 }}>
          s
        </span>

        <select
          className="compact-select"
          value={project.project.aspectRatio}
          onChange={(e) =>
            mutateProject((draft) => {
              draft.project.aspectRatio = e.target.value as AspectRatio;
            })
          }
          title="Aspect Ratio"
        >
          {ASPECT_OPTIONS.map((ar) => (
            <option key={ar} value={ar}>
              {ar}
            </option>
          ))}
        </select>

        <select
          className="compact-select"
          value={project.project.promptLanguage}
          onChange={(e) =>
            mutateProject((draft) => {
              draft.project.promptLanguage = e.target.value as PromptLanguage;
            })
          }
          title="Compiled Prompt Language"
        >
          <option value="en">EN</option>
          <option value="zh">中文</option>
        </select>

        <button onClick={undo} disabled={past.length === 0} title="Undo (Ctrl+Z)">
          <Undo2 size={13} />
        </button>
        <button onClick={redo} disabled={future.length === 0} title="Redo (Ctrl+Shift+Z)">
          <Redo2 size={13} />
        </button>

        <button onClick={newBlankProject} title="New Blank Project">
          <FilePlus2 size={13} />
        </button>
        <button onClick={loadDemoProject} title="Load Demo Project">
          <Wand2 size={13} />
        </button>
        <button onClick={handleOpen} title="Open .larkspur.json or Import legacy .h3proj.json">
          <FolderOpen size={13} />
        </button>
        <button onClick={handleSave} title="Save .larkspur.json">
          <Save size={13} />
        </button>
        <button className="primary" onClick={handleExportBundle} title="Export Compiled .larkjob.json Bundle">
          <Download size={13} />
          Export
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.larkspur"
          style={{ display: "none" }}
          onChange={handleBrowserFile}
        />
      </div>
    </header>
  );
};
