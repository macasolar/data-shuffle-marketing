import type { StepHandler } from "../types.js";
import { defOf, targetOutput } from "./util.js";

// Files proposals and gaps as `proposed`; only a person confirms them in the portal.
export const kbPropose: StepHandler = async (ctx) => {
  const def = defOf(ctx, "kb-propose");
  const out = (await targetOutput(ctx, def.target)) as {
    kbProposals?: { content: string; reason: string }[];
    gaps?: { claim: string; reason: string }[];
  };
  const source = `job:${ctx.job.id}/${def.target}`;
  const rows = [
    ...(out.kbProposals ?? []).map((p) => ({ content: p.content, reason: p.reason, source })),
    ...(out.gaps ?? []).map((g) => ({ content: g.claim, reason: `vacío: ${g.reason}`, source: `${source}#gap` })),
  ].map((r) => ({ ...r, tenantId: ctx.tenant.id, jobId: ctx.job.id }));
  if (rows.length) await ctx.deps.store.insertKbProposals(rows);
  return { status: "succeeded", output: { proposed: rows.length } };
};
