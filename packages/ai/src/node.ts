import fs from "node:fs";
import path from "node:path";
import { BUILTIN_DEFAULT_SKILL, type SkillDocument } from "./types.js";

export function loadSkillsFromDirectories(directories: string[]): SkillDocument[] {
  const skills: SkillDocument[] = [BUILTIN_DEFAULT_SKILL];
  const seen = new Set<string>([BUILTIN_DEFAULT_SKILL.id]);

  for (const dir of directories) {
    if (!dir || !fs.existsSync(dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
        const id = `file:${entry.name.replace(/\.md$/i, "")}`;
        if (seen.has(id)) continue;
        seen.add(id);
        skills.push({
          id,
          name: entry.name.replace(/\.md$/i, ""),
          source: fullPath,
          content: fs.readFileSync(fullPath, "utf8"),
        });
      } else if (entry.isDirectory()) {
        const skillMd = path.join(fullPath, "SKILL.md");
        if (fs.existsSync(skillMd)) {
          const id = `skill:${entry.name}`;
          if (seen.has(id)) continue;
          seen.add(id);
          skills.push({
            id,
            name: entry.name,
            source: skillMd,
            content: fs.readFileSync(skillMd, "utf8"),
          });
        }
      }
    }
  }
  return skills;
}
