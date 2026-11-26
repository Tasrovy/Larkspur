export type PanelId =
  | "cast"
  | "world"
  | "assets"
  | "timeline"
  | "inspector"
  | "compiled"
  | "ai"
  | "mcp"
  | "bundle";

export type DropZone = "center" | "left" | "right" | "top" | "bottom";
export type SplitDirection = "row" | "column";

export interface DockPaneNode {
  id: string;
  type: "pane";
  tabs: PanelId[];
  activeTab: PanelId;
}

export interface DockSplitNode {
  id: string;
  type: "split";
  direction: SplitDirection;
  sizes: number[];
  children: DockNode[];
}

export type DockNode = DockPaneNode | DockSplitNode;

export interface PanelMeta {
  id: PanelId;
  title: string;
  shortTitle: string;
  group: "library" | "stage" | "output" | "inspector";
}

export const PANEL_CATALOG: Record<PanelId, PanelMeta> = {
  cast: { id: "cast", title: "Cast & Characters", shortTitle: "Cast", group: "library" },
  world: { id: "world", title: "World (Style & Env)", shortTitle: "World", group: "library" },
  assets: { id: "assets", title: "Media Assets", shortTitle: "Assets", group: "library" },
  timeline: { id: "timeline", title: "Director Timeline", shortTitle: "Timeline", group: "stage" },
  inspector: { id: "inspector", title: "Inspector", shortTitle: "Inspector", group: "inspector" },
  compiled: { id: "compiled", title: "Compiled Prompts", shortTitle: "Compiled", group: "output" },
  ai: { id: "ai", title: "AI Assembly Studio", shortTitle: "AI Studio", group: "output" },
  mcp: { id: "mcp", title: "MCP Server", shortTitle: "MCP", group: "output" },
  bundle: { id: "bundle", title: "Job Bundle (.larkjob)", shortTitle: "Bundle", group: "output" },
};

export const ALL_PANEL_IDS: PanelId[] = [
  "cast",
  "world",
  "assets",
  "timeline",
  "inspector",
  "compiled",
  "ai",
  "mcp",
  "bundle",
];

let nodeSeq = 1;
export function nextDockId(prefix: string): string {
  nodeSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${nodeSeq.toString(36)}`;
}

export type WorkspacePresetId = "editing" | "director" | "ai-studio" | "focus";

export interface WorkspacePreset {
  id: WorkspacePresetId;
  label: string;
  description: string;
  createLayout: () => DockNode;
}

export const WORKSPACE_PRESETS: WorkspacePreset[] = [
  {
    id: "editing",
    label: "Editing (Pr)",
    description: "Classic NLE workspace: Library / Prompt Monitor / Inspector on top, full-width Timeline across the bottom.",
    createLayout: () => ({
      id: "root_editing",
      type: "split",
      direction: "column",
      sizes: [56, 44],
      children: [
        {
          id: "top_row",
          type: "split",
          direction: "row",
          sizes: [22, 50, 28],
          children: [
            {
              id: "pane_library",
              type: "pane",
              tabs: ["cast", "world", "assets"],
              activeTab: "cast",
            },
            {
              id: "pane_monitor",
              type: "pane",
              tabs: ["compiled", "ai", "mcp", "bundle"],
              activeTab: "compiled",
            },
            {
              id: "pane_inspector",
              type: "pane",
              tabs: ["inspector"],
              activeTab: "inspector",
            },
          ],
        },
        {
          id: "pane_timeline",
          type: "pane",
          tabs: ["timeline"],
          activeTab: "timeline",
        },
      ],
    }),
  },
  {
    id: "director",
    label: "Director",
    description: "Left Library, center stacked Timeline + Output Workbench, right Inspector.",
    createLayout: () => ({
      id: "root_director",
      type: "split",
      direction: "row",
      sizes: [20, 54, 26],
      children: [
        {
          id: "pane_dir_lib",
          type: "pane",
          tabs: ["cast", "world", "assets"],
          activeTab: "cast",
        },
        {
          id: "split_dir_center",
          type: "split",
          direction: "column",
          sizes: [56, 44],
          children: [
            {
              id: "pane_dir_timeline",
              type: "pane",
              tabs: ["timeline"],
              activeTab: "timeline",
            },
            {
              id: "pane_dir_out",
              type: "pane",
              tabs: ["compiled", "ai", "mcp", "bundle"],
              activeTab: "compiled",
            },
          ],
        },
        {
          id: "pane_dir_insp",
          type: "pane",
          tabs: ["inspector"],
          activeTab: "inspector",
        },
      ],
    }),
  },
  {
    id: "ai-studio",
    label: "AI & MCP",
    description: "Side-by-side AI Assembly, Compiled Prompts, and MCP Protocol above a compact Timeline.",
    createLayout: () => ({
      id: "root_ai",
      type: "split",
      direction: "column",
      sizes: [64, 36],
      children: [
        {
          id: "split_ai_top",
          type: "split",
          direction: "row",
          sizes: [36, 36, 28],
          children: [
            {
              id: "pane_ai_main",
              type: "pane",
              tabs: ["ai", "mcp"],
              activeTab: "ai",
            },
            {
              id: "pane_ai_compiled",
              type: "pane",
              tabs: ["compiled", "bundle"],
              activeTab: "compiled",
            },
            {
              id: "pane_ai_insp",
              type: "pane",
              tabs: ["inspector", "cast", "world", "assets"],
              activeTab: "inspector",
            },
          ],
        },
        {
          id: "pane_ai_timeline",
          type: "pane",
          tabs: ["timeline"],
          activeTab: "timeline",
        },
      ],
    }),
  },
  {
    id: "focus",
    label: "Timeline Focus",
    description: "Wide Timeline & Inspector for rapid beat editing.",
    createLayout: () => ({
      id: "root_focus",
      type: "split",
      direction: "row",
      sizes: [72, 28],
      children: [
        {
          id: "pane_focus_tl",
          type: "pane",
          tabs: ["timeline", "compiled"],
          activeTab: "timeline",
        },
        {
          id: "pane_focus_insp",
          type: "pane",
          tabs: ["inspector", "cast", "world", "assets"],
          activeTab: "inspector",
        },
      ],
    }),
  },
];

export function createPresetLayout(presetId: WorkspacePresetId): DockNode {
  const found = WORKSPACE_PRESETS.find((p) => p.id === presetId) ?? WORKSPACE_PRESETS[0];
  return found.createLayout();
}

export function normalizeSizes(sizes: number[], count: number): number[] {
  if (count <= 0) return [];
  if (sizes.length !== count) {
    return Array.from({ length: count }, () => 100 / count);
  }
  const safe = sizes.map((s) => (Number.isFinite(s) && s > 0 ? s : 100 / count));
  const sum = safe.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return Array.from({ length: count }, () => 100 / count);
  return safe.map((v) => (v / sum) * 100);
}

export function collectOpenPanels(node: DockNode): Set<PanelId> {
  const open = new Set<PanelId>();
  const walk = (n: DockNode) => {
    if (n.type === "pane") {
      for (const tab of n.tabs) open.add(tab);
    } else {
      for (const child of n.children) walk(child);
    }
  };
  walk(node);
  return open;
}

export function findPaneContaining(node: DockNode, panelId: PanelId): DockPaneNode | null {
  if (node.type === "pane") {
    return node.tabs.includes(panelId) ? node : null;
  }
  for (const child of node.children) {
    const found = findPaneContaining(child, panelId);
    if (found) return found;
  }
  return null;
}

export function findFirstPane(node: DockNode): DockPaneNode {
  if (node.type === "pane") return node;
  return findFirstPane(node.children[0]);
}

export function pruneLayout(node: DockNode): DockNode | null {
  if (node.type === "pane") {
    if (node.tabs.length === 0) return null;
    const activeTab = node.tabs.includes(node.activeTab) ? node.activeTab : node.tabs[0];
    return { ...node, activeTab };
  }

  const nextChildren: DockNode[] = [];
  const nextSizes: number[] = [];
  const baseSizes = normalizeSizes(node.sizes, node.children.length);

  for (let i = 0; i < node.children.length; i += 1) {
    const pruned = pruneLayout(node.children[i]);
    if (!pruned) continue;
    // Flatten nested splits of the same direction for cleaner resizing
    if (pruned.type === "split" && pruned.direction === node.direction) {
      const childNorm = normalizeSizes(pruned.sizes, pruned.children.length);
      for (let j = 0; j < pruned.children.length; j += 1) {
        nextChildren.push(pruned.children[j]);
        nextSizes.push((baseSizes[i] * childNorm[j]) / 100);
      }
    } else {
      nextChildren.push(pruned);
      nextSizes.push(baseSizes[i]);
    }
  }

  if (nextChildren.length === 0) return null;
  if (nextChildren.length === 1) return nextChildren[0];
  return {
    ...node,
    children: nextChildren,
    sizes: normalizeSizes(nextSizes, nextChildren.length),
  };
}

export function resizeSplitInTree(
  root: DockNode,
  splitId: string,
  gutterIndex: number,
  deltaPercent: number,
  minPercent = 10,
): DockNode {
  if (root.type === "pane") return root;
  if (root.id === splitId) {
    const sizes = normalizeSizes(root.sizes, root.children.length);
    if (gutterIndex < 0 || gutterIndex >= sizes.length - 1) return root;
    const pairTotal = sizes[gutterIndex] + sizes[gutterIndex + 1];
    const effectiveMin = Math.min(minPercent, pairTotal / 2);
    const nextLeft = Math.min(pairTotal - effectiveMin, Math.max(effectiveMin, sizes[gutterIndex] + deltaPercent));
    const nextRight = pairTotal - nextLeft;
    const nextSizes = [...sizes];
    nextSizes[gutterIndex] = nextLeft;
    nextSizes[gutterIndex + 1] = nextRight;
    return { ...root, sizes: nextSizes };
  }
  return {
    ...root,
    children: root.children.map((child) =>
      resizeSplitInTree(child, splitId, gutterIndex, deltaPercent, minPercent),
    ),
  };
}

export function equalizeSplitInTree(root: DockNode, splitId: string): DockNode {
  if (root.type === "pane") return root;
  if (root.id === splitId) {
    return {
      ...root,
      sizes: Array.from({ length: root.children.length }, () => 100 / root.children.length),
    };
  }
  return {
    ...root,
    children: root.children.map((c) => equalizeSplitInTree(c, splitId)),
  };
}

export function activateTabInTree(root: DockNode, paneId: string, panelId: PanelId): DockNode {
  if (root.type === "pane") {
    if (root.id === paneId && root.tabs.includes(panelId)) {
      return { ...root, activeTab: panelId };
    }
    return root;
  }
  return {
    ...root,
    children: root.children.map((c) => activateTabInTree(c, paneId, panelId)),
  };
}

export function focusPanelInTree(root: DockNode, panelId: PanelId): DockNode {
  if (root.type === "pane") {
    if (root.tabs.includes(panelId)) {
      return { ...root, activeTab: panelId };
    }
    return root;
  }
  return {
    ...root,
    children: root.children.map((c) => focusPanelInTree(c, panelId)),
  };
}

function removePanelRaw(root: DockNode, panelId: PanelId): DockNode {
  if (root.type === "pane") {
    if (!root.tabs.includes(panelId)) return root;
    const tabs = root.tabs.filter((t) => t !== panelId);
    const activeTab = root.activeTab === panelId ? tabs[0] ?? root.activeTab : root.activeTab;
    return { ...root, tabs, activeTab };
  }
  return {
    ...root,
    children: root.children.map((c) => removePanelRaw(c, panelId)),
  };
}

export function closePanelInTree(root: DockNode, panelId: PanelId): DockNode {
  const open = collectOpenPanels(root);
  if (open.size <= 1) return root; // Always keep at least one panel visible
  const pruned = pruneLayout(removePanelRaw(root, panelId));
  return pruned ?? root;
}

export function movePanelInTree(
  root: DockNode,
  panelId: PanelId,
  targetPaneId: string,
  zone: DropZone,
  insertBeforeTab?: PanelId,
): DockNode {
  const sourcePane = findPaneContaining(root, panelId);
  if (sourcePane && sourcePane.id === targetPaneId) {
    // Reorder within same pane if center drop, or ignore splitting a single-tab pane with itself
    if (zone === "center") {
      return replaceNode(root, targetPaneId, (pane) => {
        if (pane.type !== "pane") return pane;
        const without = pane.tabs.filter((t) => t !== panelId);
        const idx = insertBeforeTab ? without.indexOf(insertBeforeTab) : -1;
        const tabs =
          idx >= 0 ? [...without.slice(0, idx), panelId, ...without.slice(idx)] : [...without, panelId];
        return { ...pane, tabs, activeTab: panelId };
      });
    }
    if (sourcePane.tabs.length <= 1) return root;
  }

  // Remove panel from old location (without losing targetPaneId even if splitting same pane)
  const stripped = removePanelRaw(root, panelId);

  const inserted = replaceNode(stripped, targetPaneId, (target) => {
    if (target.type !== "pane") return target;
    if (zone === "center") {
      const without = target.tabs.filter((t) => t !== panelId);
      const idx = insertBeforeTab ? without.indexOf(insertBeforeTab) : -1;
      const tabs =
        idx >= 0 ? [...without.slice(0, idx), panelId, ...without.slice(idx)] : [...without, panelId];
      return { ...target, tabs, activeTab: panelId };
    }

    const newPane: DockPaneNode = {
      id: nextDockId("pane"),
      type: "pane",
      tabs: [panelId],
      activeTab: panelId,
    };
    const direction: SplitDirection = zone === "left" || zone === "right" ? "row" : "column";
    const placeFirst = zone === "left" || zone === "top";
    return {
      id: nextDockId("split"),
      type: "split",
      direction,
      sizes: [50, 50],
      children: placeFirst ? [newPane, target] : [target, newPane],
    };
  });

  return pruneLayout(inserted) ?? root;
}

export function openPanelInTree(root: DockNode, panelId: PanelId): DockNode {
  if (findPaneContaining(root, panelId)) {
    return focusPanelInTree(root, panelId);
  }
  const group = PANEL_CATALOG[panelId].group;
  // Try docking alongside a sibling panel in the same semantic group first
  let preferredPane: DockPaneNode | null = null;
  for (const id of ALL_PANEL_IDS) {
    if (PANEL_CATALOG[id].group === group) {
      preferredPane = findPaneContaining(root, id);
      if (preferredPane) break;
    }
  }
  const targetPane = preferredPane ?? findFirstPane(root);
  return replaceNode(root, targetPane.id, (pane) => {
    if (pane.type !== "pane") return pane;
    return { ...pane, tabs: [...pane.tabs, panelId], activeTab: panelId };
  });
}

function replaceNode(root: DockNode, targetId: string, updater: (node: DockNode) => DockNode): DockNode {
  if (root.id === targetId) return updater(root);
  if (root.type === "pane") return root;
  return {
    ...root,
    children: root.children.map((child) => replaceNode(child, targetId, updater)),
  };
}

export function isValidDockNode(raw: unknown): raw is DockNode {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string") return false;
  if (obj.type === "pane") {
    return (
      Array.isArray(obj.tabs) &&
      obj.tabs.length > 0 &&
      obj.tabs.every((t) => typeof t === "string" && t in PANEL_CATALOG) &&
      typeof obj.activeTab === "string" &&
      obj.tabs.includes(obj.activeTab)
    );
  }
  if (obj.type === "split") {
    return (
      (obj.direction === "row" || obj.direction === "column") &&
      Array.isArray(obj.children) &&
      obj.children.length >= 2 &&
      obj.children.every((c) => isValidDockNode(c)) &&
      Array.isArray(obj.sizes) &&
      obj.sizes.length === obj.children.length
    );
  }
  return false;
}
