import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: {
    alias: {
      "@larkspur/ir": path.join(root, "packages/ir/src/index.ts"),
      "@larkspur/formats": path.join(root, "packages/formats/src/index.ts"),
      "@larkspur/target-minimax-h3": path.join(root, "packages/target-minimax-h3/src/index.ts"),
      "@larkspur/target-generic": path.join(root, "packages/target-generic/src/index.ts"),
      "@larkspur/ai": path.join(root, "packages/ai/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
