import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import electronPath from "electron";

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(here, "..");

const runNode = (script) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: desktopRoot, stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Exited with ${code}`))));
  });

await runNode(path.join(here, "build-electron.mjs"));

const viteProc = spawn(
  process.platform === "win32" ? "npm.cmd" : "npm",
  ["run", "dev:web"],
  { cwd: desktopRoot, stdio: "inherit" },
);

async function waitForVite(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for Vite at ${url}`);
}

const devUrl = "http://localhost:5173";
await waitForVite(devUrl);

const electronProc = spawn(String(electronPath), ["."], {
  cwd: desktopRoot,
  stdio: "inherit",
  env: { ...process.env, LARKSPUR_DEV_URL: devUrl },
});

electronProc.on("exit", () => {
  viteProc.kill();
  process.exit(0);
});
