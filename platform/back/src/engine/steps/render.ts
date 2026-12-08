import { resolveModel } from "../../llm/models.js";
import { SocialPostsOutput } from "../../workflows/schemas.js";
import { newRef } from "../links.js";
import { StepError, type StepHandler } from "../types.js";
import { aspectFor, contentHash, freshArtifact, defOf, targetOutput, type MediaItem } from "./util.js";

// Fields the code sets, never the model: on the page itself or through a carousel's cover./close. override.
export const CODE_FIELDS = new Set(["whatsapp", "ref", "slide", "total"]);
const baseName = (key: string) => key.replace(/^(cover|close)\./, "");

/** The model's templateFields without the code-owned ones, plus the tenant's WhatsApp and the piece's ref. */
export function renderFields(modelFields: Record<string, string>, code: { whatsapp: string; ref: string }): Record<string, string> {
  const kept = Object.entries(modelFields).filter(([k]) => !CODE_FIELDS.has(baseName(k)));
  return { ...Object.fromEntries(kept), whatsapp: code.whatsapp, ref: code.ref };
}

type ImageContent = { postIndex: number; urls?: string[]; alt: string; pieceRef: string };

// Brand HTML templates to PNG (or a generated image when the post asks for one), uploaded to media storage.
// Each piece gets its ref here, before it is printed on the image; metricool-schedule reuses it for the post.
export const renderStep: StepHandler = async (ctx) => {
  const def = defOf(ctx, "render");
  const parsed = SocialPostsOutput.safeParse(await targetOutput(ctx, def.target));
  if (!parsed.success) throw new StepError(`render needs SocialPostsOutput from "${def.target}"`);
  const media: MediaItem[] = [];
  for (const [i, post] of parsed.data.posts.entries()) {
    // Only what is printed or generated: an edit of the post text alone keeps the image.
    const hash = contentHash({ template: post.template, templateFields: post.templateFields, slides: post.slides, imagePrompt: post.imagePrompt, network: post.network });
    const init = { tenantId: ctx.tenant.id, jobId: ctx.job.id, stepId: ctx.step.stepId, kind: "image" as const, network: post.network, itemIndex: i };
    const { art } = await freshArtifact(ctx, i, hash, { ...init, content: { postIndex: i, alt: post.altText, pieceRef: newRef() } }, ["pieceRef"]);
    const content = art.content as ImageContent;
    if (content.urls?.length) {
      media.push({ postIndex: i, network: post.network, urls: content.urls, alt: post.altText, ref: content.pieceRef });
      continue;
    }
    let pngs: Buffer[];
    if (post.imagePrompt) {
      const { model } = resolveModel("default-image");
      const img = await ctx.deps.images.generate({ prompt: post.imagePrompt, model, aspectRatio: aspectFor(post.network) });
      await ctx.addCost("image", img.costUsd, img.model);
      pngs = [img.png];
    } else {
      const fields = renderFields(post.templateFields, { whatsapp: ctx.tenant.settings.whatsapp ?? "", ref: content.pieceRef });
      pngs = (await ctx.deps.renderer.render({ template: post.template, fields, slides: post.slides })).pngs;
    }
    const uploaded: string[] = [];
    for (const [k, png] of pngs.entries()) {
      uploaded.push((await ctx.deps.media.put(ctx.tenant.id, `${ctx.job.id}-${i}-${k}-${hash.slice(0, 8)}.png`, png, "image/png")).url);
    }
    await ctx.deps.store.updateArtifact(art.id, { content: { ...content, urls: uploaded }, mediaUrl: uploaded[0] ?? null });
    media.push({ postIndex: i, network: post.network, urls: uploaded, alt: post.altText, ref: content.pieceRef });
  }
  return { status: "succeeded", output: { media } };
};
