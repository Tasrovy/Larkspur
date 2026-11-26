import { describe, expect, it } from "vitest";
import { createDemoProject, validateProjectIR } from "@larkspur/ir";
import { minimaxH3Target } from "@larkspur/target-minimax-h3";
import {
  createZipArchive,
  detectImportFormat,
  detectMediaKind,
  exportProjectEdl,
  exportProjectFountain,
  exportProjectOtio,
  exportProjectSrt,
  exportProjectVtt,
  exportProjectYaml,
  exportPromptsTxt,
  exportShotlistCsv,
  exportStoryboardMarkdown,
  exportToFormat,
  importEdlAsProject,
  importFountainAsProject,
  importFromBuffer,
  importOtioAsProject,
  importProjectYaml,
  importSubtitlesAsProject,
  importSubtitlesIntoProject,
  packLarkspurArchive,
  readZipArchive,
  unpackProjectArchive,
} from "@larkspur/formats";

describe("@larkspur/formats", () => {
  it("detects extended media and project/exchange extensions", () => {
    expect(detectMediaKind("hero.webp")).toBe("image");
    expect(detectMediaKind("plate.avif")).toBe("image");
    expect(detectMediaKind("ref_motion.mov")).toBe("video");
    expect(detectMediaKind("clip.mkv")).toBe("video");
    expect(detectMediaKind("dialogue.flac")).toBe("audio");
    expect(detectMediaKind("sfx.opus")).toBe("audio");
    expect(detectMediaKind("notes.txt")).toBeNull();

    expect(detectImportFormat("scene.larkspur")).toBe("larkspur-archive");
    expect(detectImportFormat("legacy.h3proj")).toBe("h3proj-archive");
    expect(detectImportFormat("scene.yaml")).toBe("yaml");
    expect(detectImportFormat("subs.srt")).toBe("srt");
    expect(detectImportFormat("captions.vtt")).toBe("vtt");
    expect(detectImportFormat("script.fountain")).toBe("fountain");
    expect(detectImportFormat("cut.edl")).toBe("edl");
    expect(detectImportFormat("timeline.otio")).toBe("otio");
  });

  it("reads/writes Store & Deflate ZIP archives with CRC-32 and zip-slip protection", async () => {
    const largeText = "Larkspur timeline beat ".repeat(200);
    const bytes = await createZipArchive([
      { name: "hello.txt", data: largeText, compress: true },
      { name: "bin/data.bin", data: new Uint8Array([1, 2, 3, 4]), compress: false },
    ]);
    const entries = await readZipArchive(bytes);
    expect(new TextDecoder().decode(entries.get("hello.txt")!.data)).toBe(largeText);
    expect([...entries.get("bin/data.bin")!.data]).toEqual([1, 2, 3, 4]);

    // Corrupt a payload byte to trigger CRC-32 failure
    const tampered = new Uint8Array(bytes);
    tampered[50] ^= 0xff;
    await expect(readZipArchive(tampered)).rejects.toThrow();

    await expect(createZipArchive([{ name: "../escape.txt", data: "nope" }])).rejects.toThrow(/Unsafe ZIP/);
  });

  it("packs and unpacks self-contained .larkspur and legacy .h3proj ZIP archives", async () => {
    const demo = createDemoProject();
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const archive = await packLarkspurArchive(demo, [
      { assetId: "asset_lin_ref", archivePath: "assets/images/lin.png", data: fakePng },
    ]);

    const unpacked = await unpackProjectArchive(archive);
    expect(unpacked.sourceFormat).toBe("larkspur-archive");
    expect(unpacked.project.project.name).toBe(demo.project.name);
    expect(unpacked.project.assets.find((a) => a.id === "asset_lin_ref")?.path).toBe("assets/images/lin.png");
    expect([...unpacked.embeddedFiles.get("assets/images/lin.png")!]).toEqual([...fakePng]);

    // Legacy .h3proj ZIP archive compatibility
    const legacyManifest = {
      format: "minimax-h3-director-project",
      version: 1,
      project: { id: "h3_zip", name: "Legacy Zipped", duration_seconds: 5, prompt_language: "英文" },
      assets: [{ id: "img_1", kind: "image", path: "assets/a.png" }],
      characters: [{ id: "c1", card: { name: "Mira" }, instance: { actor_id: "actor_1" }, reference_asset: "img_1" }],
      style: { card: {}, reference_asset: null },
      environment: { card: { name: "Street" }, instance: {}, reference_asset: null },
      tracks: [],
    };
    const h3Zip = await createZipArchive([
      { name: "project.json", data: JSON.stringify(legacyManifest) },
      { name: "assets/a.png", data: fakePng, compress: false },
    ]);
    const fromLegacy = await importFromBuffer({ filename: "old.h3proj", data: h3Zip });
    expect(fromLegacy.format).toBe("h3proj-archive");
    expect(fromLegacy.project.project.name).toBe("Legacy Zipped");
    expect(fromLegacy.embeddedFiles?.has("assets/a.png")).toBe(true);
  });

  it("round-trips YAML project files losslessly", () => {
    const demo = createDemoProject();
    const yaml = exportProjectYaml(demo);
    expect(yaml).toContain("format: larkspur-director-project");
    const restored = importProjectYaml(yaml);
    expect(restored.project.name).toBe(demo.project.name);
    expect(restored.characters).toHaveLength(2);
    expect(validateProjectIR(restored).filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("exports and imports SRT and WebVTT subtitles with speaker routing", () => {
    const demo = createDemoProject();
    const srt = exportProjectSrt(demo);
    expect(srt).toContain("00:00:04,000 --> 00:00:08,000");
    expect(srt).toContain("Lin: You brought the manifest?");

    const vtt = exportProjectVtt(demo);
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    expect(vtt).toContain("<v Lin>You brought the manifest?");

    const sampleSrt = [
      "1",
      "00:00:00,500 --> 00:00:03,000",
      "Lin: Stay near the glass.",
      "",
      "2",
      "00:00:03,200 --> 00:00:06,500",
      "Nova: Copy that, moving now.",
    ].join("\n");

    const asNew = importSubtitlesAsProject(sampleSrt, "Radio Comms");
    expect(asNew.characters.map((c) => c.card.name)).toEqual(["Lin", "Nova"]);
    expect(validateProjectIR(asNew).filter((i) => i.severity === "error")).toHaveLength(0);

    const merged = importSubtitlesIntoProject(demo, sampleSrt, { replaceExistingSpeech: true });
    expect(merged.importedCount).toBe(2);
    expect(merged.project.characters.some((c) => c.card.name === "Nova")).toBe(true);
  });

  it("round-trips Fountain screenplays", () => {
    const demo = createDemoProject();
    const fountain = exportProjectFountain(demo);
    expect(fountain).toContain("Title: Rain Overpass Encounter");
    expect(fountain).toContain("LIN");
    expect(fountain).toContain("You brought the manifest?");

    const imported = importFountainAsProject(fountain);
    expect(imported.project.name).toBe("Rain Overpass Encounter");
    expect(imported.characters.some((c) => c.card.name === "Lin")).toBe(true);
    expect(validateProjectIR(imported).filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("exports and imports CMX 3600 EDL with 01:00:00:00 NLE offset normalization", () => {
    const demo = createDemoProject();
    const compiled = minimaxH3Target.compile(demo);
    const edl = exportProjectEdl(demo, compiled);
    expect(edl).toContain("TITLE: RAIN OVERPASS ENCOUNTER");
    expect(edl).toContain("001  AX       V     C        00:00:00:00 00:00:04:00 00:00:00:00 00:00:04:00");
    expect(edl).toContain("002  AX       V     C        00:00:00:00 00:00:04:00 00:00:04:00 00:00:08:00");

    const prEdl = [
      "TITLE: PREMIERE_CUT",
      "FCM: NON-DROP FRAME",
      "",
      "001  AX       V     C        00:00:00:00 00:00:03:00 01:00:00:00 01:00:03:00",
      "* FROM CLIP NAME: SHOT_A",
      "* COMMENT: Wide establishing tracking shot",
      "",
      "002  AX       V     C        00:00:00:00 00:00:04:12 01:00:03:00 01:00:07:12",
      "* FROM CLIP NAME: SHOT_B",
      "* COMMENT: Tight close-up reaction",
    ].join("\n");

    const imported = importEdlAsProject(prEdl, 24);
    expect(imported.project.name).toBe("PREMIERE_CUT");
    expect(imported.project.durationSeconds).toBeCloseTo(7.5, 1);
    const clips = imported.tracks.find((t) => t.type === "actor")!.clips;
    expect(clips).toHaveLength(2);
    expect(clips[0].startTime).toBe(0);
    expect(clips[1].startTime).toBe(3);
    expect(validateProjectIR(imported).filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("round-trips OpenTimelineIO (.otio) timelines losslessly", () => {
    const demo = createDemoProject();
    const otio = exportProjectOtio(demo, 24);
    const parsedJson = JSON.parse(otio) as { OTIO_SCHEMA: string; tracks: { children: unknown[] } };
    expect(parsedJson.OTIO_SCHEMA).toBe("Timeline.1");
    expect(parsedJson.tracks.children.length).toBe(demo.tracks.length);

    const imported = importOtioAsProject(otio);
    expect(imported.project.name).toBe(demo.project.name);
    expect(imported.characters).toHaveLength(demo.characters.length);
    expect(imported.tracks.find((t) => t.id === "track_char_lin")?.clips).toHaveLength(3);
    expect(validateProjectIR(imported).filter((i) => i.severity === "error")).toHaveLength(0);
  });

  it("exports Markdown storyboard, CSV shotlist, plain TXT, and unified dispatch", async () => {
    const demo = createDemoProject();
    const compiled = minimaxH3Target.compile(demo);
    const bundle = minimaxH3Target.exportBundle(demo, compiled);

    const md = exportStoryboardMarkdown(demo, compiled);
    expect(md).toContain("# Rain Overpass Encounter");
    expect(md).toContain("### Segment 1");
    expect(md).toContain("subject_definitions:");

    const csv = exportShotlistCsv(demo);
    expect(csv.split("\r\n")[0]).toContain("Track,TrackType,ActorMacro,ClipID");
    expect(csv).toContain("clip_lin_turn");

    const txt = exportPromptsTxt(compiled);
    expect(txt).toContain("Segment 1/2");

    const unified = await exportToFormat({ format: "larkjob-json", project: demo, compiled, bundle });
    expect(unified.binary).toBe(false);
    expect(JSON.parse(String(unified.data)).format).toBe("larkspur-compiled-job");
  });
});
