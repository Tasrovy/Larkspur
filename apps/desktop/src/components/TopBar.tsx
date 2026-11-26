import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Download,
  FilePlus2,
  FolderOpen,
  Globe,
  LayoutGrid,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
  Wand2,
} from "lucide-react";
import brandIcon from "../assets/brand-icon.png";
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
  WORKSPACE_PRESETS,
} from "../layout/dockTree";
import { useLayoutStore } from "../layout/useLayoutStore";
import { useI18n, type LocaleId, type TranslationKey } from "../i18n/useI18nStore";

const ASPECT_OPTIONS: AspectRatio[] = ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"];

export const TopBar: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const panelsMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [panelsOpen, setPanelsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const { locale, locales, setLocale, t } = useI18n();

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
        setStatusMessage(err instanceof Error ? err.message : String(err));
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
      setStatusMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSave = async () => {
    if (window.larkspur) {
      try {
        const res = await window.larkspur.saveProject(project, filePath);
        if (res) markSaved(res.filePath);
      } catch (err) {
        setStatusMessage(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    await handleExportFormat("larkspur-json");
  };

  const handleExportFormat = async (format: ExportFormatId) => {
    setExportOpen(false);
    if (
      (format === "larkjob-json" || format === "prompts-txt" || format === "storyboard-md") &&
      !compileOutcome.compiled
    ) {
      setStatusMessage(t("status.cannotExport"));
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
        if (res) setStatusMessage(t("status.exportedTo", { format, path: res.filePath }));
      } catch (err) {
        setStatusMessage(err instanceof Error ? err.message : String(err));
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
        typeof exported.data === "string" ? exported.data : new Uint8Array(exported.data);
      const blob = new Blob([blobPart], { type: exported.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (project.project.name || "larkspur").replace(/[^a-zA-Z0-9_-]+/g, "_");
      a.download = `${safeName}.${exported.extension}`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(t("status.downloaded", { name: `${safeName}.${exported.extension}` }));
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const projectFormats = EXPORT_FORMAT_CATALOG.filter((f) => f.category === "project");
  const deliverableFormats = EXPORT_FORMAT_CATALOG.filter((f) => f.category === "deliverable");
  const exchangeFormats = EXPORT_FORMAT_CATALOG.filter((f) => f.category === "exchange");

  return (
    <header className="topbar">
      <div className="topbar-group">
        <div className="brand" title={t("app.title")}>
          <img src={brandIcon} alt="Larkspur" className="brand-logo" />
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
          placeholder={t("app.projectNamePlaceholder")}
        />
        {dirty && <span className="badge amber">{t("app.unsaved")}</span>}

        <select
          className="target-select"
          value={activeTargetId}
          onChange={(e) => {
            setActiveTargetId(e.target.value);
            setSelection({ kind: "target" });
            focusOrOpenPanel("inspector");
          }}
          title={t("app.targetTooltip")}
        >
          {targets.map((target) => (
            <option key={target.id} value={target.id}>
              {t("app.targetPrefix", { name: target.name })}
            </option>
          ))}
        </select>

        <div className="workspace-pill-bar" title={t("app.workspaceTooltip")}>
          {WORKSPACE_PRESETS.map((preset) => {
            const label = t(`preset.${preset.id}.label` as TranslationKey);
            const desc = t(`preset.${preset.id}.desc` as TranslationKey);
            return (
              <button
                key={preset.id}
                className={`workspace-pill ${presetId === preset.id ? "active" : ""}`}
                onClick={() => {
                  applyPreset(preset.id);
                  setStatusMessage(t("status.switchedLayout", { label }));
                }}
                title={desc}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="topbar-group">
        <div className="locale-picker" title={t("app.uiLangTooltip")}>
          <Globe size={13} className="muted" />
          <select
            className="compact-select"
            value={locale}
            onChange={(e) => {
              const nextLocale = e.target.value as LocaleId;
              setLocale(nextLocale);
              const found = locales.find((l) => l.id === nextLocale);
              if (found?.status === "placeholder") {
                setStatusMessage(t("app.uiLangPlaceholderNote", { lang: found.nativeName }));
              } else {
                setStatusMessage(t("status.localeSwitched", { name: found?.nativeName ?? nextLocale }));
              }
            }}
          >
            {locales.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nativeName}
                {item.badge ? ` (${item.badge})` : ""}
              </option>
            ))}
          </select>
        </div>

        <div ref={panelsMenuRef} className="popover-anchor">
          <button onClick={() => setPanelsOpen((v) => !v)} title={t("app.panelsTooltip")}>
            <LayoutGrid size={13} />
            {t("app.panels")}
          </button>
          {panelsOpen && (
            <div className="popover-menu">
              <div className="popover-header">
                <span>{t("app.togglePanels")}</span>
                <button
                  className="ghost"
                  style={{ padding: "2px 6px", fontSize: 11 }}
                  onClick={() => {
                    resetLayout();
                    setStatusMessage(t("status.resetLayout"));
                  }}
                >
                  <RotateCcw size={11} /> {t("app.resetLayout")}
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
                    <span>{t(`panel.${panelId}.title` as TranslationKey)}</span>
                  </button>
                );
              })}
              <div className="popover-footer">{t("app.panelsHint")}</div>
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
          title={t("app.durationTooltip")}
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
          title={t("app.aspectRatioTooltip")}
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
          title={t("app.promptLangTooltip")}
        >
          <option value="zh">提示词:中文</option>
          <option value="en">Prompt:EN</option>
        </select>

        <button onClick={undo} disabled={past.length === 0} title={t("app.undo")}>
          <Undo2 size={13} />
        </button>
        <button onClick={redo} disabled={future.length === 0} title={t("app.redo")}>
          <Redo2 size={13} />
        </button>

        <button onClick={newBlankProject} title={t("app.newProject")}>
          <FilePlus2 size={13} />
        </button>
        <button onClick={loadDemoProject} title={t("app.loadDemo")}>
          <Wand2 size={13} />
        </button>
        <button onClick={handleOpen} title={t("app.importTooltip")}>
          <FolderOpen size={13} />
          {t("app.import")}
        </button>
        <button onClick={handleSave} title={t("app.save")}>
          <Save size={13} />
        </button>

        <div ref={exportMenuRef} className="popover-anchor">
          <button
            className="primary"
            onClick={() => setExportOpen((v) => !v)}
            title={t("app.exportTooltip")}
          >
            <Download size={13} />
            {t("app.export")}
            <ChevronDown size={12} />
          </button>
          {exportOpen && (
            <div className="popover-menu" style={{ width: 292 }}>
              <div className="popover-header">
                <span>{t("app.exportGroupDeliverable")}</span>
              </div>
              {deliverableFormats.map((fmt) => (
                <button
                  key={fmt.id}
                  className="popover-item"
                  onClick={() => void handleExportFormat(fmt.id as ExportFormatId)}
                  title={fmt.description}
                >
                  <span>{t(`format.${fmt.id}` as TranslationKey)}</span>
                </button>
              ))}

              <div className="popover-header" style={{ marginTop: 6 }}>
                <span>{t("app.exportGroupProject")}</span>
              </div>
              {projectFormats.map((fmt) => (
                <button
                  key={fmt.id}
                  className="popover-item"
                  onClick={() => void handleExportFormat(fmt.id as ExportFormatId)}
                  title={fmt.description}
                >
                  <span>{t(`format.${fmt.id}` as TranslationKey)}</span>
                </button>
              ))}

              <div className="popover-header" style={{ marginTop: 6 }}>
                <span>{t("app.exportGroupExchange")}</span>
              </div>
              {exchangeFormats.map((fmt) => (
                <button
                  key={fmt.id}
                  className="popover-item"
                  onClick={() => void handleExportFormat(fmt.id as ExportFormatId)}
                  title={fmt.description}
                >
                  <span>{t(`format.${fmt.id}` as TranslationKey)}</span>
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
