import {
  BRIEF_ID,
  checkArticleLinks,
  checkBannedPhrases,
  checkCitations,
  checkLinkConsistency,
  checkEmDash,
  checkWordLimits,
  checkWrittenUrls,
  claimsOf,
  staleReason,
  urlsIn,
  type CheckResult,
} from "../../checks/index.js";
import type { KbEntry } from "../../connectors/types.js";
import type { CheckName } from "../../workflows/loader.js";
import type { OutputSchemaName } from "../../workflows/schemas.js";
import { StepError, type Deps, type Job, type StepHandler, type Tenant } from "../types.js";
import { defOf, schemaNameOf, targetOutput } from "./util.js";

// Workflows whose input is a brief written by a person: their claims may cite "brief". Never global.
export const BRIEF_WORKFLOWS = new Set(["blog-article"]);

// Outputs that reach a publish step: the URL guard runs on them whatever the workflow yaml lists,
// because released versions (v1, v2) do not name link-consistency.
const LINK_GUARDED = new Set<OutputSchemaName | undefined>(["SocialPostsOutput", "ArticleOutput"]);

export type CheckRun = { check: CheckName; passed: boolean } & CheckResult;
type Scope = { deps: Deps; tenant: Tenant; job: Job };

/** Confirmed entries of this tenant among the ids cited by `out`'s claims. */
async function citedEntries(c: Scope, out: unknown, allowBrief: boolean): Promise<KbEntry[]> {
  const ids = [...new Set(claimsOf(out).flatMap((cl) => cl.kbEntryIds))].filter((id) => !(allowBrief && id === BRIEF_ID));
  return ids.length ? c.deps.kb.getEntries(c.tenant.id, ids) : [];
}

/** The URL guard: no written URL in social copy; for an article only internal links and URLs from cited facts or the brief's Fuentes. */
export async function linkGuard(c: Scope, out: unknown, schema: OutputSchemaName | undefined, entries?: KbEntry[]): Promise<CheckResult> {
  if (schema === "ArticleOutput") {
    const cited = (entries ?? (await citedEntries(c, out, true))).filter((e) => e.tenantId === c.tenant.id && e.status === "confirmed");
    const fuentes = (c.job.input as { fuentes?: unknown }).fuentes;
    const allowed = new Set([...cited.flatMap((e) => [...urlsIn(`${e.content} ${e.source ?? ""}`)]), ...urlsIn(typeof fuentes === "string" ? fuentes : "")]);
    return checkArticleLinks(out, allowed);
  }
  return checkWrittenUrls(out);
}

/**
 * Runs the named checks on `out`, plus the URL guard (as link-consistency) on anything that can be published.
 * Named in the yaml, link-consistency on social posts also checks cta, linkTarget and [ENLACE]. No side effects.
 */
export async function runChecks(c: Scope, out: unknown, names: CheckName[], schema: OutputSchemaName | undefined): Promise<{ results: CheckRun[]; entries: KbEntry[] }> {
  const allowBrief = BRIEF_WORKFLOWS.has(c.job.workflowId);
  const all = LINK_GUARDED.has(schema) && !names.includes("link-consistency") ? [...names, "link-consistency" as const] : names;
  const entries = all.includes("citations") || schema === "ArticleOutput" ? await citedEntries(c, out, allowBrief) : [];
  const results: CheckRun[] = [];
  for (const name of all) {
    let r: CheckResult;
    if (name === "em-dash") r = checkEmDash(out);
    else if (name === "word-limits") r = checkWordLimits(out);
    else if (name === "banned-phrases") r = checkBannedPhrases(out);
    else if (name === "link-consistency") r = names.includes(name) && schema !== "ArticleOutput" ? checkLinkConsistency(out) : await linkGuard(c, out, schema, entries);
    else r = checkCitations(out, entries, c.tenant.id, { allowBrief, now: c.deps.now() });
    results.push({ check: name, passed: r.problems.length === 0, ...r });
  }
  return { results, entries };
}

export const check: StepHandler = async (ctx) => {
  const def = defOf(ctx, "check");
  const out = await targetOutput(ctx, def.target);
  const { results, entries } = await runChecks(ctx, out, def.checks, schemaNameOf(ctx, def.target));
  if (def.checks.includes("citations")) {
    const allowBrief = BRIEF_WORKFLOWS.has(ctx.workflow.def.id);
    const claims = claimsOf(out);
    const valid = new Set(entries.filter((e) => e.tenantId === ctx.tenant.id && e.status === "confirmed").map((e) => e.id));
    const ok = (id: string) => valid.has(id) || (allowBrief && id === BRIEF_ID);
    const backed = claims.filter((c) => c.kbEntryIds.length > 0 && c.kbEntryIds.every(ok)).length;
    const now = ctx.deps.now();
    await ctx.deps.store.insertKbEval({
      tenantId: ctx.tenant.id,
      jobId: ctx.job.id,
      coverage: claims.length ? backed / claims.length : null,
      gaps: (out as { gaps?: unknown }).gaps ?? [],
      staleCited: entries.filter((e) => valid.has(e.id) && staleReason(e, now)).length,
    });
    await ctx.deps.store.bumpEntryStats(ctx.tenant.id, [...valid], "cited");
  }
  const output = { passed: results.every((r) => r.passed), results };
  // A validation failure stops the job for a person; it is never retried.
  if (!output.passed) {
    const n = results.reduce((a, r) => a + r.problems.length, 0);
    throw new StepError(`las comprobaciones encontraron ${n} problema(s)`, output);
  }
  return { status: "succeeded", output };
};

/** The URL guard before a publish step sends anything (metricool-schedule, site-propose). */
export async function requireNoWrittenUrls(c: Scope, out: unknown, schema: OutputSchemaName) {
  const r = await linkGuard(c, out, schema);
  if (r.problems.length) {
    throw new StepError(`enlaces no permitidos: ${r.problems.map((p) => `${p.where}: ${p.message}`).join("; ")}`, { passed: false, results: [{ check: "link-consistency", passed: false, ...r }] });
  }
}
