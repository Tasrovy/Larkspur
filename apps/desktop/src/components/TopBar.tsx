import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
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
import type { AspectRatio, PromptLanguage } from "@larkspur/ir";
import {
  EXPORT_FORMAT_CATALOG,
  exportToFormat,
  importFromBuffer,
  type ExportFormatId,
} from "@larkspur/formats";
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
  const panelsMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [panelsOpen, setPanelsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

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
    if (!panelsOpen && !exportOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelsOpen && panelsMenuRef.current && !panelsMenuRef.current.contains(e.target as Node)) {
        setPanelsOpen(false);
      }
      if (exportOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [panelsOpen, exportOpen]);

  const handleOpen = async () => {
    if (window.larkspur) {
      try {
        const res = await window.larkspur.openProject({
          currentProject: project,
          mergeSubtitles: false,
          fps: compileOutcome.compiled?.fps ?? 24,
        });
        if (res) replaceProject(res.project, res.filePath, res.note);
      } catch (err) {
        setStatusMessage(`Open/Import failed: ${err instanceof Error ? err.message : String(err)}`);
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
      const bytes = new Uint8Array(await file.arrayBuffer());
      const res = await importFromBuffer({
        filename: file.name,
        data: bytes,
        currentProject: project,
        mergeSubtitles: false,
        fps: compileOutcome.compiled?.fps ?? 24,
      });
      replaceProject(res.project, res.format === "larkspur-json" ? file.name : null, res.note);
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
    await handleExportFormat("larkspur-json");
  };

  const handleExportFormat = async (format: ExportFormatId) => {
    setExportOpen(false);
    if ((format === "larkjob-json" || format === "prompts-txt" || format === "storyboard-md") && !compileOutcome.compiled) {
      setStatusMessage("Cannot export compiled output: resolve validation errors first.");
      return;
    }
    if (window.larkspur) {
      try {
        const res = await window.larkspur.exportFormat({
          format,
          project,
          compiled: compileOutcome.compiled,
          bundle: compileOutcome.bundle,
          projectFilePath: filePath,
        });
        if (res) setStatusMessage(`Exported ${format} to ${res.filePath}`);
      } catch (err) {
        setStatusMessage(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    try {
      const exported = await exportToFormat({
        format,
        project,
        compiled: compileOutcome.compiled,
        bundle: compileOutcome.bundle,
      });
      const blobPart: BlobPart =
        typeof exported.data === "string"
          ? exported.data
          : new Uint8Array(exported.data);
      const blob = new Blob([blobPart], { type: exported.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (project.project.name || "larkspur").replace(/[^a-zA-Z0-9_-]+/g, "_");
      a.download = `${safeName}.${exported.extension}`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(`Downloaded ${safeName}.${exported.extension}`);
    } catch (err) {
      setStatusMessage(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const projectFormats = EXPORT_FORMAT_CATALOG.filter((f) => f.category === "project");
  const deliverableFormats = EXPORT_FORMAT_CATALOG.filter((f) => f.category === "deliverable");
  const exchangeFormats = EXPORT_FORMAT_CATALOG.filter((f) => f.category === "exchange");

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
        <div ref={panelsMenuRef} className="popover-anchor">
          <button onClick={() => setPanelsOpen((v) => !v)} title="Show / Hide Panels & Reset Layout">
            <LayoutGrid size={13} />
            Panels
          </button>
          {panelsOpen && (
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
        <button
          onClick={handleOpen}
          title="Open / Import (.larkspur, .json, .h3proj, .yaml, .srt, .vtt, .fountain, .edl, .otio)"
        >
          <FolderOpen size={13} />
          Import
        </button>
        <button onClick={handleSave} title="Save Project (.larkspur.json / .larkspur / .yaml)">
          <Save size={13} />
        </button>

        <div ref={exportMenuRef} className="popover-anchor">
          <button
            className="primary"
            onClick={() => setExportOpen((v) => !v)}
            title="Export in multiple project, deliverable, subtitle, screenplay, and NLE formats"
          >
            <Download size={13} />
            Export
            <ChevronDown size={12} />
          </button>
          {exportOpen && (
            <div className="popover-menu" style={{ width: 292 }}>
              <div className="popover-header">
                <span>Deliverables & Prompts</span>
              </div>
              {deliverableFormats.map((fmt) => (
                <button
                  key={fmt.id}
                  className="popover-item"
                  onClick={() => void handleExportFormat(fmt.id as ExportFormatId)}
                  title={fmt.description}
                >
                  <span>{fmt.label}</span>
                </button>
              ))}

              <div className="popover-header" style={{ marginTop: 6 }}>
                <span>Project & Portable Archives</span>
              </div>
              {projectFormats.map((fmt) => (
                <button
                  key={fmt.id}
                  className="popover-item"
                  onClick={() => void handleExportFormat(fmt.id as ExportFormatId)}
                  title={fmt.description}
                >
                  <span>{fmt.label}</span>
                </button>
              ))}

              <div className="popover-header" style={{ marginTop: 6 }}>
                <span>NLE, Subtitle & Screenplay Exchange</span>
              </div>
              {exchangeFormats.map((fmt) => (
                <button
                  key={fmt.id}
                  className="popover-item"
                  onClick={() => void handleExportFormat(fmt.id as ExportFormatId)}
                  title={fmt.description}
                >
                  <span>{fmt.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".larkspur,.json,.h3proj,.yaml,.yml,.srt,.vtt,.fountain,.edl,.otio"
          style={{ display: "none" }}
          onChange={handleBrowserFile}
        />
      </div>
    </header>
  );
};
