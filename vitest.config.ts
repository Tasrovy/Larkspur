import { defineConfig } from "vitest/config";
import path from "node:path";

const root = path.resolve(__dirname);

export default defineConfig({
  resolve: {
    alias: {
      "@larkspur/ir": path.join(root, "packages/ir/src/index.ts"),
      "@larkspur/formats": path.join(root, "packages/formats/src/index.ts"),
      "@larkspur/target-minimax-h3": path.join(root, "packages/target-minimax-h3/src/index.ts"),
      "@larkspur/target-generic": path.join(root, "packages/target-generic/src/index.ts"),
      "@larkspur/ai/node": path.join(root, "packages/ai/src/node.ts"),
      "@larkspur/ai": path.join(root, "packages/ai/src/index.ts"),
      "@larkspur/mcp": path.join(root, "packages/mcp/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"],
  },
});
