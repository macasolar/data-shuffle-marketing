// {{path}} rendering for prompts. Anything that comes from a tenant, the knowledge base, a web page,
// the input or a previous step is inserted inside a data block, never as bare text (guardrail 3).

export type TemplateContext = {
  input: Record<string, unknown>;
  tenant: { name: string; slug: string; settings: Record<string, unknown> };
  facts?: unknown;
  steps: Record<string, { output: unknown }>;
  target?: unknown; // the effective output of the step's target (reviewer edits applied)
  today: string; // Panama date, YYYY-MM-DD
};

// Roots whose values are data. `today` is computed by the platform and goes in bare.
const DATA_ROOTS = new Set(["input", "tenant", "facts", "steps", "target"]);
const BARE_ROOTS = new Set(["today"]);
const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

export class TemplateError extends Error {}

/** Keeps a value from closing its block early or opening a new one. */
const neutralize = (s: string) => s.replaceAll("<<<", "< < <").replaceAll(">>>", "> > >");

export function dataBlock(source: string, value: unknown): string {
  const body = value === undefined || value === null ? "" : typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return `<<<DATOS fuente="${source}">>>\n${neutralize(body)}\n<<<FIN DATOS>>>`;
}

function lookup(ctx: TemplateContext, path: string): unknown {
  let cur: unknown = ctx;
  for (const part of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (!Object.hasOwn(cur, part)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Placeholders used by a template, for validation and the portal. */
export const placeholders = (template: string) => [...template.matchAll(PLACEHOLDER)].map((m) => m[1]!);

export function render(template: string, ctx: TemplateContext): string {
  return template.replace(PLACEHOLDER, (_, path: string) => {
    const root = path.split(".")[0]!;
    if (BARE_ROOTS.has(root) && path === root) return String(lookup(ctx, path) ?? "");
    if (!DATA_ROOTS.has(root)) throw new TemplateError(`unknown placeholder {{${path}}}`);
    if (root === "steps" && !(path.split(".")[1]! in ctx.steps)) {
      throw new TemplateError(`{{${path}}}: step "${path.split(".")[1]}" has not run before this one`);
    }
    return dataBlock(path, lookup(ctx, path));
  });
}

/** For strings that never reach a model (a knowledge base query): values go in bare, data roots only. */
export function renderPlain(template: string, ctx: TemplateContext): string {
  return template.replace(PLACEHOLDER, (_, path: string) => {
    const root = path.split(".")[0]!;
    if (!DATA_ROOTS.has(root) && !BARE_ROOTS.has(root)) throw new TemplateError(`unknown placeholder {{${path}}}`);
    const v = lookup(ctx, path);
    return v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  });
}

/** Today's date in Panama (UTC-5, no daylight saving), YYYY-MM-DD. */
export function panamaToday(now = new Date()): string {
  return new Date(now.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}
