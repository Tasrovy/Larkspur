import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import electronPath from "electron";
import { createServer } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(here, "..");

const runNode = (script) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: desktopRoot, stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Exited with ${code}`))));
  });

await runNode(path.join(here, "build-electron.mjs"));

const viteServer = await createServer({
  root: desktopRoot,
  configFile: path.join(desktopRoot, "vite.config.ts"),
});
await viteServer.listen();
viteServer.printUrls();

const devUrl = viteServer.resolvedUrls?.local?.[0] ?? "http://localhost:5173";

const electronEnv = { ...process.env, LARKSPUR_DEV_URL: devUrl };
delete electronEnv.ELECTRON_RUN_AS_NODE;

const electronProc = spawn(String(electronPath), ["."], {
  cwd: desktopRoot,
  stdio: "inherit",
  env: electronEnv,
});

let shuttingDown = false;
const shutdown = async (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!electronProc.killed) electronProc.kill();
  await viteServer.close();
  process.exit(code);
};

electronProc.on("exit", (code) => {
  void shutdown(code ?? 0);
});
process.on("SIGINT", () => {
  void shutdown(0);
});
process.on("SIGTERM", () => {
  void shutdown(0);
});
