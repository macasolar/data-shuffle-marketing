import { createHash } from "node:crypto";
import type { StepDef, StepKind } from "../../workflows/loader.js";
import { OUTPUT_SCHEMAS, type OutputSchemaName } from "../../workflows/schemas.js";
import { panamaToday, type TemplateContext } from "../../workflows/template.js";
import { StepError, type Artifact, type StepContext } from "../types.js";

export function defOf<K extends StepKind>(ctx: StepContext, kind: K): Extract<StepDef, { kind: K }> {
  if (ctx.def.kind !== kind) throw new StepError(`step ${ctx.def.id} is ${ctx.def.kind}, not ${kind}`);
  return ctx.def as Extract<StepDef, { kind: K }>;
}

/** The output schema name of an llm step, to validate its output and reviewer edits. */
export function schemaNameOf(ctx: Pick<StepContext, "workflow">, stepId: string): OutputSchemaName | undefined {
  const def = ctx.workflow.def.steps.find((s) => s.id === stepId);
  return def && (def.kind === "llm" || def.kind === "llm-review") ? def.output : undefined;
}

/** The effective output of `target`, parsed with its schema when the target names one. */
export async function targetOutput(ctx: StepContext, target: string): Promise<unknown> {
  const out = await ctx.effectiveOutput(target);
  const name = schemaNameOf(ctx, target);
  if (!name) return out;
  const parsed = OUTPUT_SCHEMAS[name].safeParse(out);
  if (!parsed.success) throw new StepError(`la salida de "${target}" no cumple ${name}: ${parsed.error.issues[0]?.message ?? ""}`);
  return parsed.data;
}

export function requireApproved(ctx: StepContext, target: string) {
  if (!ctx.isApproved(target)) throw new StepError(`"${target}" no tiene una aprobación: nada sale sin que una persona lo apruebe`);
}

export async function templateContext(ctx: StepContext, target?: string): Promise<TemplateContext> {
  const steps: TemplateContext["steps"] = {};
  let facts: unknown;
  for (const s of ctx.steps) {
    if (s.position >= ctx.step.position || s.status !== "succeeded") continue;
    steps[s.stepId] = { output: await ctx.effectiveOutput(s.stepId) };
    if (s.kind === "kb-retrieve") facts = s.output; // the latest one before this step
  }
  return {
    input: ctx.job.input,
    tenant: { name: ctx.tenant.name, slug: ctx.tenant.slug, settings: ctx.tenant.settings },
    facts,
    steps,
    target: target ? await ctx.effectiveOutput(target) : undefined,
    today: panamaToday(ctx.deps.now()),
  };
}

/** Outputs of succeeded media steps (render, image-generate) that worked on `target`. */
export function mediaFor(ctx: StepContext, target: string): MediaItem[] {
  return ctx.steps
    .filter((s) => (s.kind === "render" || s.kind === "image-generate") && s.status === "succeeded")
    .filter((s) => {
      const def = ctx.workflow.def.steps.find((d) => d.id === s.stepId);
      return def && "target" in def && def.target === target;
    })
    .flatMap((s) => ((s.output as { media?: MediaItem[] } | null)?.media ?? []));
}

/** ref: the piece's ref printed on a rendered image; the scheduled post reuses it. */
export type MediaItem = { postIndex?: number; network?: string; filename?: string; urls: string[]; alt?: string; caption?: string; ref?: string };

/** Aspect ratio for a generated image: the network's feed shape (v2 templates are 4:5, Google 4:3); articles 16:9. */
export const aspectFor = (network: string | undefined): "4:5" | "4:3" | "16:9" => (!network ? "16:9" : network === "gbp" ? "4:3" : "4:5");

export const brandIdOf = (ctx: StepContext) => {
  const id = ctx.tenant.settings.metricool?.brandId;
  if (!id) throw new StepError("el cliente no tiene metricool.brandId en su configuración");
  return id;
};

/** Hash of what an artifact was made from: a retry from an earlier step changes it, and the old artifact is stale. */
export const contentHash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 32);

type NewArtifact = Parameters<StepContext["deps"]["store"]["insertArtifact"]>[0] & { content: Record<string, unknown> };

/**
 * This step's artifact for item `i`, made from the content `hash`. A stale one (made from older content, after a
 * retry from an earlier step or a reviewer edit) is reset in place: its images, ids or PR are never reused, and what
 * it had is appended to content.superseded (rule 8: every external id stays logged). `keep` names content keys carried over (the ref printed on an image).
 */
export async function freshArtifact(ctx: StepContext, i: number, hash: string, init: NewArtifact, keep: string[] = []): Promise<{ art: Artifact; superseded?: Superseded }> {
  const a = await ctx.deps.store.findArtifact(ctx.job.id, ctx.step.stepId, i);
  if (!a) return { art: await ctx.deps.store.insertArtifact({ ...init, content: { ...init.content, hash } }) };
  const old = (a.content ?? {}) as Record<string, unknown>;
  if (old.hash === hash || old.hash === undefined) return { art: a }; // no hash: made before hashing existed, kept as it was
  const superseded: Superseded = { status: a.status, externalId: a.externalId, mediaUrl: a.mediaUrl };
  const kept = Object.fromEntries(keep.filter((k) => k in old).map((k) => [k, old[k]]));
  const patch = { status: "pending" as const, externalId: null, mediaUrl: null, content: { ...init.content, ...kept, hash, superseded: [...((old.superseded as Superseded[]) ?? []), superseded] } };
  await ctx.deps.store.updateArtifact(a.id, patch);
  return { art: { ...a, ...patch }, superseded };
}
export type Superseded = { status: Artifact["status"]; externalId: string | null; mediaUrl: string | null };
