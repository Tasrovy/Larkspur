import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(here, "..");
const repoRoot = path.resolve(desktopRoot, "../..");

const alias = {
  "@larkspur/ir": path.join(repoRoot, "packages/ir/src/index.ts"),
  "@larkspur/formats": path.join(repoRoot, "packages/formats/src/index.ts"),
  "@larkspur/target-minimax-h3": path.join(repoRoot, "packages/target-minimax-h3/src/index.ts"),
  "@larkspur/target-generic": path.join(repoRoot, "packages/target-generic/src/index.ts"),
  "@larkspur/ai": path.join(repoRoot, "packages/ai/src/index.ts"),
  "@larkspur/ai/node": path.join(repoRoot, "packages/ai/src/node.ts"),
};

await Promise.all([
  build({
    entryPoints: [path.join(desktopRoot, "electron/main.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    external: ["electron"],
    alias,
    outfile: path.join(desktopRoot, "dist-electron/main.cjs"),
  }),
  build({
    entryPoints: [path.join(desktopRoot, "electron/preload.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    external: ["electron"],
    outfile: path.join(desktopRoot, "dist-electron/preload.cjs"),
  }),
]);

console.log("[larkspur-desktop] Electron main & preload bundled cleanly.");
