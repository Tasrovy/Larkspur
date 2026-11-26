import type { CompiledProjectResult, ProjectIR } from "@larkspur/ir";

export function exportPromptsTxt(compiled: CompiledProjectResult): string {
  return `${compiled.combinedPreviewText.trim()}\n`;
}

export function exportStoryboardMarkdown(project: ProjectIR, compiled: CompiledProjectResult): string {
  const lines: string[] = [
    `# ${project.project.name || "Larkspur Director Storyboard"}`,
    "",
    `- **Target Model**: ${compiled.targetName} (\`${compiled.targetId}\`)`,
    `- **Mode**: \`${compiled.mode}\``,
    `- **Resolution**: ${compiled.width}×${compiled.height} @ ${compiled.fps} FPS (${project.project.aspectRatio})`,
    `- **Duration**: ${compiled.totalDurationSeconds.toFixed(2)}s (${compiled.totalVisibleFrames} visible frames)`,
    `- **Source Hash**: \`${compiled.sourceHash}\``,
    "",
    "## Cast",
    "",
    "| Macro | Name | Description | Reference Asset |",
    "| :--- | :--- | :--- | :--- |",
    ...project.characters.map(
      (c) =>
        `| \`{${c.actorId}}\` | ${c.card.name || "-"} | ${(c.card.description || "-").replace(/\|/g, "\\|")} | ${c.referenceAssetId || "-"} |`,
    ),
    "",
    "## Segments & Compiled Prompts",
    "",
  ];

  for (const seg of compiled.segments) {
    lines.push(
      `### Segment ${seg.plan.segmentIndex + 1} (${seg.plan.startSeconds.toFixed(2)}s – ${seg.plan.endSeconds.toFixed(2)}s)`,
      "",
      `- **Frames**: Visible \`${seg.plan.requestedFrames}f\` | Locked \`${seg.plan.lockedFrames}f\` (${seg.plan.contextMode}) | Model Gen \`${seg.plan.generationFrames}f\` (trailing \`${seg.plan.trailingFrames}f\`)`,
      `- **Source**: ${seg.hasOverride ? `Override (${seg.overrideSource ?? "manual"})` : "Deterministic Native"}`,
    );
    if (seg.references.length > 0) {
      lines.push(
        `- **Media Bindings**: ${seg.references.map((r) => `\`${r.label}\` -> ${r.role} (\`${r.assetPath}\`)`).join(", ")}`,
      );
    }
    lines.push("", "```text", seg.effectivePrompt, "```", "");
  }

  return lines.join("\n");
}

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportShotlistCsv(project: ProjectIR): string {
  const charById = new Map(project.characters.map((c) => [c.id, c]));
  const assetById = new Map(project.assets.map((a) => [a.id, a]));
  const header = [
    "Track",
    "TrackType",
    "ActorMacro",
    "ClipID",
    "Kind",
    "StartSec",
    "EndSec",
    "DurationSec",
    "Continuity",
    "Content",
    "Quality",
    "Result",
    "ReferenceRole",
    "ReferencePath",
  ];

  const rows: string[][] = [];
  for (const track of project.tracks) {
    const char = track.ownerId ? charById.get(track.ownerId) : undefined;
    for (const clip of track.clips) {
      const refAsset = clip.reference?.assetId ? assetById.get(clip.reference.assetId) : undefined;
      rows.push([
        track.name,
        track.type,
        char?.actorId ?? "",
        clip.id,
        clip.kind,
        clip.startTime.toFixed(2),
        clip.endTime.toFixed(2),
        (clip.endTime - clip.startTime).toFixed(2),
        clip.continuityMode ?? "full",
        clip.content,
        clip.quality,
        clip.result,
        clip.reference?.role ?? "",
        refAsset?.path ?? "",
      ]);
    }
  }

  rows.sort((a, b) => Number(a[5]) - Number(b[5]) || Number(a[6]) - Number(b[6]));
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
