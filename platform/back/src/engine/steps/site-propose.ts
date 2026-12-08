import { ArticleOutput } from "../../workflows/schemas.js";
import { StepError, TransientError, type StepHandler } from "../types.js";
import { requireNoWrittenUrls } from "./check.js";
import { contentHash, defOf, freshArtifact, mediaFor, requireApproved, targetOutput, type Superseded } from "./util.js";

// Opens a post/<slug> proposal on the tenant's site. A connector only proposes, never publishes.
export const sitePropose: StepHandler = async (ctx) => {
  const def = defOf(ctx, "site-propose");
  requireApproved(ctx, def.target);
  const parsed = ArticleOutput.safeParse(await targetOutput(ctx, def.target));
  if (!parsed.success) throw new StepError(`site-propose needs ArticleOutput from "${def.target}"`);
  const article = parsed.data;
  // Hard gate, whatever the workflow's check steps list: only allowed links and no raw HTML reach the site.
  await requireNoWrittenUrls(ctx, article, "ArticleOutput");
  const media = mediaFor(ctx, def.target);
  const { art } = await freshArtifact(ctx, 0, contentHash({ article, media }), {
    tenantId: ctx.tenant.id,
    jobId: ctx.job.id,
    stepId: ctx.step.stepId,
    kind: "article",
    network: null,
    itemIndex: 0,
    content: article,
  });
  if (art.status === "proposed" && art.externalId) return { status: "succeeded", output: { url: art.externalId, ref: art.ref } };

  const files = [];
  for (const m of media) {
    if (!m.filename || !m.urls[0]) continue;
    const res = await fetch(m.urls[0]);
    if (!res.ok) throw new TransientError(`no se pudo leer la imagen ${m.filename}: HTTP ${res.status}`);
    files.push({ path: m.filename, contentBase64: Buffer.from(await res.arrayBuffer()).toString("base64") });
  }
  await ctx.deps.store.updateArtifact(art.id, { status: "sending" });
  // The connector is idempotent per slug: a retry after a crash finds the same branch and PR.
  const cr = await ctx.deps.site(ctx.tenant.id).propose([
    { action: "create", type: "post", slug: article.slug, frontmatter: article.frontmatter, body: article.body, files },
  ]);
  // The connector is idempotent per slug: it hands back a PR made for an older version of this article.
  const old = ((art.content as { superseded?: Superseded[] }).superseded ?? []).some((x) => x.externalId === cr.url);
  if (old) {
    await ctx.deps.store.updateArtifact(art.id, { status: "needs_attention", externalId: cr.url });
    throw new StepError(`ya existe la propuesta ${cr.url} con una versión anterior de este artículo: ciérrela en GitHub y reintente desde la aprobación con otro slug`);
  }
  await ctx.deps.store.updateArtifact(art.id, { status: "proposed", externalId: cr.url });
  return { status: "succeeded", output: { ...cr, ref: art.ref } };
};
