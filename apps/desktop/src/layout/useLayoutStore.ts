import { create } from "zustand";
import {
  activateTabInTree,
  closePanelInTree,
  collectOpenPanels,
  createPresetLayout,
  equalizeSplitInTree,
  focusPanelInTree,
  isValidDockNode,
  movePanelInTree,
  openPanelInTree,
  resizeSplitInTree,
  type DockNode,
  type DropZone,
  type PanelId,
  type WorkspacePresetId,
} from "./dockTree";

const LAYOUT_STORAGE_KEY = "larkspur.workspaceLayout.v1";

interface PersistedLayout {
  presetId: WorkspacePresetId;
  root: DockNode;
}

function loadInitialLayout(): PersistedLayout {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedLayout>;
      if (parsed.root && isValidDockNode(parsed.root)) {
        return {
          presetId: parsed.presetId ?? "editing",
          root: parsed.root,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    presetId: "editing",
    root: createPresetLayout("editing"),
  };
}

function saveLayout(presetId: WorkspacePresetId, root: DockNode): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ presetId, root }));
  } catch {
    // ignore storage quota
  }
}

interface LayoutStoreState {
  presetId: WorkspacePresetId;
  root: DockNode;
  maximizedPanel: PanelId | null;
  focusedPanel: PanelId;
  draggingPanel: PanelId | null;

  applyPreset: (presetId: WorkspacePresetId) => void;
  resetLayout: () => void;
  resizeSplit: (splitId: string, gutterIndex: number, deltaPercent: number) => void;
  equalizeSplit: (splitId: string) => void;
  activateTab: (paneId: string, panelId: PanelId) => void;
  focusOrOpenPanel: (panelId: PanelId) => void;
  togglePanel: (panelId: PanelId) => void;
  closePanel: (panelId: PanelId) => void;
  movePanel: (panelId: PanelId, targetPaneId: string, zone: DropZone, insertBeforeTab?: PanelId) => void;
  toggleMaximizePanel: (panelId?: PanelId) => void;
  setFocusedPanel: (panelId: PanelId) => void;
  setDraggingPanel: (panelId: PanelId | null) => void;
}

const initial = loadInitialLayout();

export const useLayoutStore = create<LayoutStoreState>((set, get) => ({
  presetId: initial.presetId,
  root: initial.root,
  maximizedPanel: null,
  focusedPanel: "timeline",
  draggingPanel: null,

  applyPreset: (presetId) => {
    const root = createPresetLayout(presetId);
    saveLayout(presetId, root);
    set({ presetId, root, maximizedPanel: null });
  },

  resetLayout: () => {
    const { presetId } = get();
    const root = createPresetLayout(presetId);
    saveLayout(presetId, root);
    set({ root, maximizedPanel: null });
  },

  resizeSplit: (splitId, gutterIndex, deltaPercent) => {
    const next = resizeSplitInTree(get().root, splitId, gutterIndex, deltaPercent, 8);
    saveLayout(get().presetId, next);
    set({ root: next });
  },

  equalizeSplit: (splitId) => {
    const next = equalizeSplitInTree(get().root, splitId);
    saveLayout(get().presetId, next);
    set({ root: next });
  },

  activateTab: (paneId, panelId) => {
    const next = activateTabInTree(get().root, paneId, panelId);
    saveLayout(get().presetId, next);
    set({ root: next, focusedPanel: panelId });
  },

  focusOrOpenPanel: (panelId) => {
    const next = openPanelInTree(focusPanelInTree(get().root, panelId), panelId);
    saveLayout(get().presetId, next);
    set({ root: next, focusedPanel: panelId, maximizedPanel: null });
  },

  togglePanel: (panelId) => {
    const { root, maximizedPanel } = get();
    const isCurrentlyOpen = collectOpenPanels(root).has(panelId);
    const next = isCurrentlyOpen ? closePanelInTree(root, panelId) : openPanelInTree(root, panelId);
    saveLayout(get().presetId, next);
    set({
      root: next,
      maximizedPanel: maximizedPanel === panelId ? null : maximizedPanel,
      focusedPanel: isCurrentlyOpen ? get().focusedPanel : panelId,
    });
  },

  closePanel: (panelId) => {
    const next = closePanelInTree(get().root, panelId);
    saveLayout(get().presetId, next);
    set({
      root: next,
      maximizedPanel: get().maximizedPanel === panelId ? null : get().maximizedPanel,
    });
  },

  movePanel: (panelId, targetPaneId, zone, insertBeforeTab) => {
    const next = movePanelInTree(get().root, panelId, targetPaneId, zone, insertBeforeTab);
    saveLayout(get().presetId, next);
    set({ root: next, focusedPanel: panelId, draggingPanel: null });
  },

  toggleMaximizePanel: (panelId) => {
    const target = panelId ?? get().focusedPanel;
    set((state) => ({
      maximizedPanel: state.maximizedPanel === target ? null : target,
    }));
  },

  setFocusedPanel: (focusedPanel) => set({ focusedPanel }),
  setDraggingPanel: (draggingPanel) => set({ draggingPanel }),
}));
