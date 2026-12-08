import { staleReason } from "../../checks/index.js";
import { renderPlain } from "../../workflows/template.js";
import type { StepHandler } from "../types.js";
import { defOf, templateContext } from "./util.js";

// Facts for the tenant: confirmed and fresh only. The tenant filter is applied here again, whatever the KB returned.
export const kbRetrieve: StepHandler = async (ctx) => {
  const def = defOf(ctx, "kb-retrieve");
  const query = renderPlain(def.query, await templateContext(ctx));
  const found = await ctx.deps.kb.search(ctx.tenant.id, query, { limit: def.limit ?? 20 });
  const now = ctx.deps.now();
  const entries = [];
  const excluded: { id: string; reason: string }[] = [];
  for (const e of found) {
    if (e.tenantId !== ctx.tenant.id) continue; // another tenant's entry is not even named
    const stale = e.status === "confirmed" ? staleReason(e, now) : null;
    if (e.status !== "confirmed") excluded.push({ id: e.id, reason: "sin confirmar" });
    else if (stale) excluded.push({ id: e.id, reason: `vencido: ${stale}` });
    else entries.push({ id: e.id, content: e.content, kind: e.kind, topic: e.topic, source: e.source, confirmedAt: e.confirmedAt });
  }
  return { status: "succeeded", output: { query, entries, excluded } };
};
