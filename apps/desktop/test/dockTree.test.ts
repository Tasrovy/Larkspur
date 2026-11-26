import { describe, expect, it } from "vitest";
import {
  closePanelInTree,
  collectOpenPanels,
  createPresetLayout,
  equalizeSplitInTree,
  findPaneContaining,
  isValidDockNode,
  movePanelInTree,
  openPanelInTree,
  resizeSplitInTree,
  WORKSPACE_PRESETS,
} from "../src/layout/dockTree";

describe("Dockable split-tree layout engine", () => {
  it("produces valid layouts for every built-in workspace preset", () => {
    for (const preset of WORKSPACE_PRESETS) {
      const tree = preset.createLayout();
      expect(isValidDockNode(tree)).toBe(true);
      expect(collectOpenPanels(tree).has("timeline")).toBe(true);
    }
  });

  it("resizes adjacent split panes while enforcing min bounds and equalizes cleanly", () => {
    const root = createPresetLayout("editing");
    const resized = resizeSplitInTree(root, "root_editing", 0, 12, 10);
    expect(resized.type).toBe("split");
    if (resized.type === "split") {
      expect(resized.sizes[0]).toBeCloseTo(68, 2);
      expect(resized.sizes[1]).toBeCloseTo(32, 2);
    }

    const clamped = resizeSplitInTree(root, "root_editing", 0, 90, 10);
    if (clamped.type === "split") {
      expect(clamped.sizes[0]).toBeCloseTo(90, 2);
      expect(clamped.sizes[1]).toBeCloseTo(10, 2);
    }

    const equalized = equalizeSplitInTree(clamped, "root_editing");
    if (equalized.type === "split") {
      expect(equalized.sizes[0]).toBeCloseTo(50, 2);
      expect(equalized.sizes[1]).toBeCloseTo(50, 2);
    }
  });

  it("docks tabs by stacking (center) and splitting (left/right/top/bottom) and prunes empty panes", () => {
    let tree = createPresetLayout("editing");

    // Split AI Studio to the right of Compiled Prompts
    tree = movePanelInTree(tree, "ai", "pane_monitor", "right");
    expect(isValidDockNode(tree)).toBe(true);
    const aiPane = findPaneContaining(tree, "ai");
    const compiledPane = findPaneContaining(tree, "compiled");
    expect(aiPane).not.toBeNull();
    expect(compiledPane).not.toBeNull();
    expect(aiPane?.id).not.toBe(compiledPane?.id);

    // Move AI back into Compiled pane as a tab
    tree = movePanelInTree(tree, "ai", compiledPane!.id, "center");
    expect(findPaneContaining(tree, "ai")?.id).toBe(compiledPane!.id);
    expect(isValidDockNode(tree)).toBe(true);

    // Close a panel and reopen it
    tree = closePanelInTree(tree, "mcp");
    expect(collectOpenPanels(tree).has("mcp")).toBe(false);
    tree = openPanelInTree(tree, "mcp");
    expect(collectOpenPanels(tree).has("mcp")).toBe(true);
  });
});
