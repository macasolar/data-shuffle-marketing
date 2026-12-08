import type { MetricsResult, PieceMetrics } from "../../connectors/types.js";
import { panamaToday } from "../../workflows/template.js";
import type { StepHandler } from "../types.js";
import { brandIdOf, defOf } from "./util.js";

// Per-piece numbers from Metricool (read scope), joined with what the platform published:
// ref, postType, cta, linkTarget and the leads logged against the ref. Clicks land on the artifacts for /results.
export const metricsFetch: StepHandler = async (ctx) => {
  const def = defOf(ctx, "metrics-fetch");
  const brandId = brandIdOf(ctx);
  const to = panamaToday(ctx.deps.now());
  const from = panamaToday(new Date(ctx.deps.now().getTime() - def.days * 86_400_000));
  const client = ctx.deps.metricool(ctx.tenant.id, "read");
  const metrics = await client.getPostMetrics({ brandId, from, to });
  const known = new Map((await ctx.deps.store.piecesByExternalIds(ctx.tenant.id, metrics.map((m) => m.postId))).map((p) => [p.externalId, p]));
  const pieces: PieceMetrics[] = [];
  for (const m of metrics) {
    const p = known.get(m.postId);
    if (!p) continue; // published outside the platform: no ref to learn from
    if (m.clicks != null) await ctx.deps.store.setClicks(ctx.tenant.id, m.postId, m.clicks);
    const c = p.content as { postType?: string; cta?: string; linkTarget?: string; publishAt?: string };
    pieces.push({
      ref: p.ref,
      network: m.network,
      externalId: m.postId,
      postType: c.postType ?? null,
      cta: c.cta ?? null,
      linkTarget: c.linkTarget ?? null,
      publishAt: c.publishAt ?? null,
      clicks: m.clicks,
      impressions: m.impressions,
      interactions: m.interactions,
      leads: p.leads,
    });
  }
  pieces.sort((a, b) => b.leads - a.leads || (b.clicks ?? 0) - (a.clicks ?? 0));
  const output: MetricsResult = { from, to, pieces, gbpSearchKeywords: await client.getGbpSearchKeywords({ brandId, from, to }) };
  return { status: "succeeded", output };
};
