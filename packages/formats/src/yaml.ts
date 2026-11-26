import YAML from "yaml";
import { loadProjectFromUnknownJson, type ProjectIR } from "@larkspur/ir";

export function exportProjectYaml(project: ProjectIR): string {
  return YAML.stringify(project, {
    indent: 2,
    lineWidth: 120,
  });
}

export function importProjectYaml(yamlText: string): ProjectIR {
  const parsed = YAML.parse(yamlText);
  return loadProjectFromUnknownJson(parsed);
}
