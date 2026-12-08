// Reads workflows/<id>/v<N>/workflow.yaml and its prompts from the repo, validated with zod.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { isModelAlias } from "../llm/models.js";
import { InputField, OUTPUT_SCHEMAS } from "./schemas.js";

export const CHECK_NAMES = ["em-dash", "word-limits", "banned-phrases", "citations", "link-consistency"] as const;
export type CheckName = (typeof CHECK_NAMES)[number];

const stepId = z.string().regex(/^[a-z][a-z0-9-]*$/, "step ids are lowercase with dashes");
const promptPath = z.string().regex(/^prompts\/[a-z0-9][a-z0-9._-]*\.md$/, "prompts live in prompts/<name>.md");
const outputName = z.enum(Object.keys(OUTPUT_SCHEMAS) as [keyof typeof OUTPUT_SCHEMAS, ...(keyof typeof OUTPUT_SCHEMAS)[]]);
const modelAlias = z.string().refine(isModelAlias, "unknown model alias (see back/src/llm/models.ts)");
const maxTokens = z.number().int().positive().max(65_536);
const base = { id: stepId };
const targeted = { ...base, target: stepId };

// The closed set of step kinds: one handler each in engine/steps/<kind>.ts.
export const StepDef = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("kb-retrieve"), query: z.string().min(1), limit: z.number().int().positive().max(50).optional() }),
  z.strictObject({
    ...base,
    kind: z.literal("llm"),
    system: promptPath.optional(),
    prompt: promptPath,
    output: outputName,
    model: modelAlias,
    max_output_tokens: maxTokens,
  }),
  z.strictObject({
    ...targeted,
    kind: z.literal("llm-review"),
    system: promptPath.optional(),
    prompt: promptPath,
    output: z.literal("ReviewOutput").default("ReviewOutput"),
    model: modelAlias,
    max_output_tokens: maxTokens.default(4000),
  }),
  z.strictObject({ ...targeted, kind: z.literal("check"), checks: z.array(z.enum(CHECK_NAMES)).min(1) }),
  z.strictObject({ ...targeted, kind: z.literal("render") }),
  z.strictObject({ ...targeted, kind: z.literal("image-generate"), model: modelAlias.default("default-image") }),
  z.strictObject({ ...targeted, kind: z.literal("approval") }),
  // days_ahead: the pilot rule is at least 3 days ahead, so a person can cancel in Metricool.
  z.strictObject({ ...targeted, kind: z.literal("metricool-schedule"), days_ahead: z.number().int().min(3).default(3) }),
  z.strictObject({ ...targeted, kind: z.literal("site-propose") }),
  z.strictObject({ ...base, kind: z.literal("site-list"), type: z.string().default("post") }),
  z.strictObject({ ...targeted, kind: z.literal("kb-propose") }),
  z.strictObject({ ...base, kind: z.literal("metrics-fetch"), days: z.number().int().positive().max(365).default(30) }),
  z.strictObject({ ...base, kind: z.literal("audit-fetch") }),
  z.strictObject({ ...base, kind: z.literal("url-fetch") }),
]);
export type StepDef = z.infer<typeof StepDef>;
export type StepKind = StepDef["kind"];
export const STEP_KINDS = StepDef.options.map((o) => o.shape.kind.value) as StepKind[];

export const WorkflowDef = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  version: z.number().int().positive(),
  title: z.string().min(1),
  description: z.string().optional(),
  input: z.strictObject({ fields: z.array(InputField) }),
  steps: z.array(StepDef).min(1),
});
export type WorkflowDef = z.infer<typeof WorkflowDef>;

export type LoadedVersion = {
  def: WorkflowDef;
  dir: string;
  hash: string;
  prompts: Record<string, string>; // relative path -> content
  notes: string | null;
  yaml: string;
};

export class WorkflowError extends Error {}

const VERSION_DIR = /^v([1-9][0-9]*)$/;

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => statSync(join(dir, f)).isFile())
    .map((f) => f.split(sep).join("/"))
    .sort();
}

/** sha256 over every file of a version dir: relative path and bytes, in sorted order. */
export function hashVersionDir(dir: string): string {
  const h = createHash("sha256");
  for (const f of filesUnder(dir)) {
    h.update(f).update("\0").update(readFileSync(join(dir, f))).update("\0");
  }
  return h.digest("hex");
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Loads and validates one version. Throws WorkflowError with every problem found. */
export function loadVersion(root: string, id: string, version: number): LoadedVersion {
  const dir = resolve(root, id, `v${version}`);
  if (!dir.startsWith(resolve(root) + sep)) throw new WorkflowError(`invalid workflow path ${id}/v${version}`);
  const file = join(dir, "workflow.yaml");
  if (!existsSync(file)) throw new WorkflowError(`${id}/v${version}: workflow.yaml not found`);
  const yaml = readFileSync(file, "utf8");
  let raw: unknown;
  try {
    raw = parseYaml(yaml);
  } catch (e) {
    throw new WorkflowError(`${id}/v${version}: workflow.yaml does not parse: ${(e as Error).message}`);
  }
  const parsed = WorkflowDef.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new WorkflowError(`${id}/v${version}: ${issues}`);
  }
  const def = parsed.data;
  const problems: string[] = [];
  if (def.id !== id) problems.push(`id is "${def.id}" but the folder is ${id}`);
  if (def.version !== version) problems.push(`version is ${def.version} but the folder is v${version}`);

  const seen = new Set<string>();
  const prompts: Record<string, string> = {};
  for (const step of def.steps) {
    if (seen.has(step.id)) problems.push(`step id "${step.id}" is repeated`);
    if ("target" in step && !seen.has(step.target)) problems.push(`step "${step.id}" targets "${step.target}", which is not an earlier step`);
    seen.add(step.id);
    for (const p of [("system" in step && step.system) || undefined, "prompt" in step ? step.prompt : undefined]) {
      if (!p) continue;
      const path = join(dir, p);
      if (!existsSync(path)) problems.push(`step "${step.id}": ${p} does not exist`);
      else prompts[p] = readFileSync(path, "utf8");
    }
  }
  const names = new Set<string>();
  for (const f of def.input.fields) {
    if (names.has(f.name)) problems.push(`input field "${f.name}" is repeated`);
    names.add(f.name);
  }
  if (problems.length) throw new WorkflowError(`${id}/v${version}: ${problems.join("; ")}`);

  const notesPath = join(dir, "NOTES.md");
  return {
    def,
    dir,
    hash: hashVersionDir(dir),
    prompts,
    notes: existsSync(notesPath) ? readFileSync(notesPath, "utf8") : null,
    yaml,
  };
}

/** Every workflow id and its version numbers found on disk, sorted. */
export function listVersions(root: string): { id: string; versions: number[] }[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[a-z][a-z0-9-]*$/.test(d.name))
    .map((d) => ({
      id: d.name,
      versions: readdirSync(join(root, d.name), { withFileTypes: true })
        .map((v) => (v.isDirectory() ? VERSION_DIR.exec(v.name) : null))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => Number(m[1]))
        .sort((a, b) => a - b),
    }))
    .filter((w) => w.versions.length > 0)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Optional English display text for a workflow, outside its version folders so no lock hash covers it. */
export const WorkflowEn = z.strictObject({
  title: z.string().min(1),
  description: z.string().optional(),
  fields: z
    .record(z.string(), z.strictObject({ label: z.string().min(1).optional(), options: z.record(z.string(), z.string()).optional() }))
    .optional(),
});
export type WorkflowEn = z.infer<typeof WorkflowEn>;

/** workflows/<id>/en.yaml, validated; null when absent. Throws WorkflowError when it is invalid. */
export function loadTranslation(root: string, id: string): WorkflowEn | null {
  const file = join(root, id, "en.yaml");
  if (!existsSync(file)) return null;
  let parsed;
  try {
    parsed = WorkflowEn.safeParse(parseYaml(readFileSync(file, "utf8")));
  } catch (e) {
    throw new WorkflowError(`${id}/en.yaml does not parse: ${(e as Error).message}`);
  }
  if (!parsed.success) throw new WorkflowError(`${id}/en.yaml: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return parsed.data;
}

export const relativeTo = (root: string, path: string) => relative(root, path).split(sep).join("/");
