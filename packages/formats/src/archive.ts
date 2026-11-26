import { loadProjectFromUnknownJson, type ProjectIR } from "@larkspur/ir";
import { createZipArchive, readZipArchive, sanitizeArchiveEntryPath, type ZipEntryInput } from "./zip.js";

export interface EmbeddedAssetInput {
  assetId: string;
  archivePath: string;
  data: Uint8Array;
}

export interface UnpackedProjectArchive {
  project: ProjectIR;
  sourceFormat: "larkspur-archive" | "h3proj-archive";
  embeddedFiles: Map<string, Uint8Array>;
}

/**
 * Packs a ProjectIR and optional embedded binary assets into a portable `.larkspur` ZIP package.
 */
export async function packLarkspurArchive(
  project: ProjectIR,
  embeddedAssets: EmbeddedAssetInput[] = [],
): Promise<Uint8Array> {
  const cloned = structuredClone(project);
  const entries: ZipEntryInput[] = [];
  const pathByAssetId = new Map<string, string>();

  for (const item of embeddedAssets) {
    const safePath = sanitizeArchiveEntryPath(item.archivePath);
    pathByAssetId.set(item.assetId, safePath);
    entries.push({
      name: safePath,
      data: item.data,
      compress: false, // media formats (png/jpg/mp4/mp3) are already compressed
    });
  }

  for (const asset of cloned.assets) {
    const embeddedPath = pathByAssetId.get(asset.id);
    if (embeddedPath) {
      asset.path = embeddedPath;
    }
  }

  entries.unshift({
    name: "project.larkspur.json",
    data: JSON.stringify(cloned, null, 2),
    compress: true,
  });

  return createZipArchive(entries);
}

/**
 * Unpacks either a `.larkspur` archive or a legacy ComfyUI `.h3proj` ZIP archive into a validated ProjectIR.
 */
export async function unpackProjectArchive(bytes: Uint8Array): Promise<UnpackedProjectArchive> {
  const entries = await readZipArchive(bytes);
  const decoder = new TextDecoder("utf-8");

  const larkspurEntry =
    entries.get("project.larkspur.json") ??
    [...entries.values()].find((e) => e.name.toLowerCase().endsWith(".larkspur.json"));
  const legacyEntry =
    entries.get("project.json") ??
    [...entries.values()].find((e) => e.name.toLowerCase().endsWith(".h3proj.json"));

  const manifestEntry = larkspurEntry ?? legacyEntry;
  if (!manifestEntry) {
    throw new Error("Archive does not contain project.larkspur.json or legacy project.json");
  }

  const parsed = JSON.parse(decoder.decode(manifestEntry.data)) as Record<string, unknown>;
  const sourceFormat =
    parsed.format === "minimax-h3-director-project" ? "h3proj-archive" : "larkspur-archive";
  const project = loadProjectFromUnknownJson(parsed);

  const embeddedFiles = new Map<string, Uint8Array>();
  for (const [name, entry] of entries.entries()) {
    if (name === manifestEntry.name) continue;
    embeddedFiles.set(name, entry.data);
  }

  return { project, sourceFormat, embeddedFiles };
}
