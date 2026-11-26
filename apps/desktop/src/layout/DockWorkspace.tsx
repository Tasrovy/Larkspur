import React, { useRef, useState } from "react";
import {
  Bot,
  Cpu,
  FileJson,
  Film,
  Image,
  Maximize2,
  Minimize2,
  Palette,
  Sliders,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  collectOpenPanels,
  normalizeSizes,
  PANEL_CATALOG,
  type DockNode,
  type DockPaneNode,
  type DockSplitNode,
  type DropZone,
  type PanelId,
} from "./dockTree";
import { useLayoutStore } from "./useLayoutStore";
import { useI18n, type TranslationKey } from "../i18n/useI18nStore";

const DND_MIME = "application/x-larkspur-panel";

function PanelIcon({ panelId }: { panelId: PanelId }) {
  switch (panelId) {
    case "cast":
      return <Users size={12} />;
    case "world":
      return <Palette size={12} />;
    case "assets":
      return <Image size={12} />;
    case "timeline":
      return <Film size={12} />;
    case "inspector":
      return <Sliders size={12} />;
    case "compiled":
      return <Sparkles size={12} />;
    case "ai":
      return <Bot size={12} />;
    case "mcp":
      return <Cpu size={12} />;
    case "bundle":
      return <FileJson size={12} />;
  }
}

function detectDropZone(event: React.DragEvent, element: HTMLElement): DropZone {
  const rect = element.getBoundingClientRect();
  const rx = (event.clientX - rect.left) / Math.max(1, rect.width);
  const ry = (event.clientY - rect.top) / Math.max(1, rect.height);
  const edge = 0.24;
  if (rx < edge && rx <= ry && rx <= 1 - ry) return "left";
  if (rx > 1 - edge && 1 - rx <= ry && 1 - rx <= 1 - ry) return "right";
  if (ry < edge) return "top";
  if (ry > 1 - edge) return "bottom";
  return "center";
}

interface DockWorkspaceProps {
  renderPanel: (panelId: PanelId) => React.ReactNode;
}

const DockPaneView: React.FC<{
  node: DockPaneNode;
  renderPanel: (panelId: PanelId) => React.ReactNode;
  canClose: boolean;
}> = ({ node, renderPanel, canClose }) => {
  const { t } = useI18n();
  const {
    focusedPanel,
    maximizedPanel,
    draggingPanel,
    activateTab,
    closePanel,
    movePanel,
    toggleMaximizePanel,
    setFocusedPanel,
    setDraggingPanel,
  } = useLayoutStore();

  const bodyRef = useRef<HTMLDivElement>(null);
  const [dropZone, setDropZone] = useState<DropZone | null>(null);
  const [tabDropTarget, setTabDropTarget] = useState<PanelId | null>(null);

  const isFocused = focusedPanel === node.activeTab;

  const extractDraggedPanel = (event: React.DragEvent): PanelId | null => {
    const raw = event.dataTransfer.getData(DND_MIME) || draggingPanel;
    if (raw && raw in PANEL_CATALOG) return raw as PanelId;
    return null;
  };

  const handleBodyDragOver = (event: React.DragEvent) => {
    if (!draggingPanel && !event.dataTransfer.types.includes(DND_MIME)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (bodyRef.current) {
      setDropZone(detectDropZone(event, bodyRef.current));
    }
  };

  const handleBodyDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const panelId = extractDraggedPanel(event);
    const zone = bodyRef.current ? detectDropZone(event, bodyRef.current) : "center";
    setDropZone(null);
    setTabDropTarget(null);
    if (panelId) {
      movePanel(panelId, node.id, zone);
    }
  };

  const handleTabBarDragOver = (event: React.DragEvent) => {
    if (!draggingPanel && !event.dataTransfer.types.includes(DND_MIME)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropZone("center");
  };

  const handleTabBarDrop = (event: React.DragEvent, beforeTab?: PanelId) => {
    event.preventDefault();
    event.stopPropagation();
    const panelId = extractDraggedPanel(event);
    setDropZone(null);
    setTabDropTarget(null);
    if (panelId) {
      movePanel(panelId, node.id, "center", beforeTab);
    }
  };

  const dropLabel = (zone: DropZone, dragged: PanelId): string => {
    const panel = t(`panel.${dragged}.short` as TranslationKey);
    const keyMap: Record<DropZone, TranslationKey> = {
      center: "dock.dropCenter",
      left: "dock.dropLeft",
      right: "dock.dropRight",
      top: "dock.dropTop",
      bottom: "dock.dropBottom",
    };
    return t(keyMap[zone], { panel });
  };

  return (
    <div
      className={`dock-pane ${isFocused ? "focused" : ""}`}
      onMouseDown={() => setFocusedPanel(node.activeTab)}
    >
      <div
        className="dock-tabbar"
        onDragOver={handleTabBarDragOver}
        onDragLeave={() => {
          setDropZone(null);
          setTabDropTarget(null);
        }}
        onDrop={(e) => handleTabBarDrop(e)}
      >
        <div
          className="dock-tabbar-tabs"
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
        >
          {node.tabs.map((panelId) => {
            const title = t(`panel.${panelId}.title` as TranslationKey);
            const shortTitle = t(`panel.${panelId}.short` as TranslationKey);
            const active = panelId === node.activeTab;
            return (
              <div
                key={panelId}
                className={`dock-tab ${active ? "active" : ""} ${tabDropTarget === panelId ? "drop-before" : ""}`}
                draggable
                onClick={() => activateTab(node.id, panelId)}
                onDoubleClick={() => toggleMaximizePanel(panelId)}
                onDragStart={(e) => {
                  e.dataTransfer.setData(DND_MIME, panelId);
                  e.dataTransfer.effectAllowed = "move";
                  setDraggingPanel(panelId);
                }}
                onDragEnd={() => {
                  setDraggingPanel(null);
                  setDropZone(null);
                  setTabDropTarget(null);
                }}
                onDragOver={(e) => {
                  if (!draggingPanel && !e.dataTransfer.types.includes(DND_MIME)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setTabDropTarget(panelId);
                }}
                onDrop={(e) => handleTabBarDrop(e, panelId)}
                title={t("dock.tabTooltip", { title })}
              >
                <PanelIcon panelId={panelId} />
                <span className="dock-tab-label">{shortTitle}</span>
                {canClose && (
                  <button
                    className="dock-tab-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      closePanel(panelId);
                    }}
                    title={t("dock.closePanel", { title })}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="dock-tabbar-actions">
          <button
            className="dock-icon-btn"
            onClick={() => toggleMaximizePanel(node.activeTab)}
            title={t("dock.maximize")}
          >
            {maximizedPanel === node.activeTab ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
        </div>
      </div>

      <div
        ref={bodyRef}
        className="dock-pane-body"
        onDragOver={handleBodyDragOver}
        onDragLeave={(e) => {
          if (bodyRef.current && !bodyRef.current.contains(e.relatedTarget as Node | null)) {
            setDropZone(null);
          }
        }}
        onDrop={handleBodyDrop}
      >
        {renderPanel(node.activeTab)}

        {dropZone && draggingPanel && (
          <div className={`dock-drop-overlay zone-${dropZone}`}>
            <span className="dock-drop-badge">{dropLabel(dropZone, draggingPanel)}</span>
          </div>
        )}
      </div>
    </div>
  );
};

const DockSplitView: React.FC<{
  node: DockSplitNode;
  renderPanel: (panelId: PanelId) => React.ReactNode;
  canClose: boolean;
}> = ({ node, renderPanel, canClose }) => {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const { resizeSplit, equalizeSplit } = useLayoutStore();
  const [activeGutter, setActiveGutter] = useState<number | null>(null);
  const sizes = normalizeSizes(node.sizes, node.children.length);
  const isRow = node.direction === "row";

  const beginResize = (event: React.PointerEvent, gutterIndex: number) => {
    event.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const axisPx = isRow ? rect.width : rect.height;
    if (axisPx <= 0) return;

    let lastPos = isRow ? event.clientX : event.clientY;
    setActiveGutter(gutterIndex);
    document.body.style.cursor = isRow ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";

    const onMove = (moveEvent: PointerEvent) => {
      const currentPos = isRow ? moveEvent.clientX : moveEvent.clientY;
      const deltaPx = currentPos - lastPos;
      if (deltaPx === 0) return;
      lastPos = currentPos;
      const deltaPercent = (deltaPx / axisPx) * 100;
      resizeSplit(node.id, gutterIndex, deltaPercent);
    };

    const onUp = () => {
      setActiveGutter(null);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div ref={containerRef} className={`dock-split direction-${node.direction}`}>
      {node.children.map((child, idx) => (
        <React.Fragment key={child.id}>
          <div className="dock-split-child" style={{ flexBasis: `${sizes[idx]}%` }}>
            <DockNodeView node={child} renderPanel={renderPanel} canClose={canClose} />
          </div>
          {idx < node.children.length - 1 && (
            <div
              className={`dock-splitter ${isRow ? "vertical" : "horizontal"} ${activeGutter === idx ? "active" : ""}`}
              onPointerDown={(e) => beginResize(e, idx)}
              onDoubleClick={() => equalizeSplit(node.id)}
              title={t("dock.splitterTooltip")}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

const DockNodeView: React.FC<{
  node: DockNode;
  renderPanel: (panelId: PanelId) => React.ReactNode;
  canClose: boolean;
}> = ({ node, renderPanel, canClose }) => {
  if (node.type === "pane") {
    return <DockPaneView node={node} renderPanel={renderPanel} canClose={canClose} />;
  }
  return <DockSplitView node={node} renderPanel={renderPanel} canClose={canClose} />;
};

export const DockWorkspace: React.FC<DockWorkspaceProps> = ({ renderPanel }) => {
  const { t } = useI18n();
  const { root, maximizedPanel, toggleMaximizePanel } = useLayoutStore();
  const openCount = collectOpenPanels(root).size;

  if (maximizedPanel) {
    const title = t(`panel.${maximizedPanel}.title` as TranslationKey);
    return (
      <div className="dock-workspace">
        <div className="dock-pane focused">
          <div className="dock-tabbar">
            <div
          className="dock-tabbar-tabs"
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
        >
              <div className="dock-tab active" onDoubleClick={() => toggleMaximizePanel(maximizedPanel)}>
                <PanelIcon panelId={maximizedPanel} />
                <span className="dock-tab-label">
                  {title}
                  {t("dock.maximizedSuffix")}
                </span>
              </div>
            </div>
            <div className="dock-tabbar-actions">
              <button
                className="primary"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={() => toggleMaximizePanel(maximizedPanel)}
              >
                <Minimize2 size={11} /> {t("dock.restore")}
              </button>
            </div>
          </div>
          <div className="dock-pane-body">{renderPanel(maximizedPanel)}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="dock-workspace">
      <DockNodeView node={root} renderPanel={renderPanel} canClose={openCount > 1} />
    </div>
  );
};
