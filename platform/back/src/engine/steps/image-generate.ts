import { resolveModel, type ModelAlias } from "../../llm/models.js";
import { StepError, type StepHandler } from "../types.js";
import { aspectFor, contentHash, freshArtifact, defOf, targetOutput, type MediaItem } from "./util.js";

// Every generated image is labelled as an illustration, never presented as real.
export const ILLUSTRATIVE_CAPTION = "Ejemplo ilustrativo, datos ficticios.";

export const imageGenerate: StepHandler = async (ctx) => {
  const def = defOf(ctx, "image-generate");
  const out = (await targetOutput(ctx, def.target)) as {
    images?: { filename: string; prompt: string; alt: string }[];
    posts?: { network: string; imagePrompt?: string; altText: string }[];
  };
  const wanted: (MediaItem & { prompt: string })[] = [
    ...(out.images ?? []).map((im) => ({ filename: im.filename, prompt: im.prompt, alt: im.alt, urls: [] })),
    ...(out.posts ?? []).flatMap((p, i) => (p.imagePrompt ? [{ postIndex: i, network: p.network, prompt: p.imagePrompt, alt: p.altText, urls: [] }] : [])),
  ];
  if (!wanted.length) throw new StepError(`"${def.target}" no pide ninguna imagen`);
  const { model } = resolveModel(def.model as ModelAlias);
  const media: MediaItem[] = [];
  for (const [i, w] of wanted.entries()) {
    const hash = contentHash({ prompt: w.prompt, network: w.network, filename: w.filename });
    const { art } = await freshArtifact(ctx, i, hash, {
      tenantId: ctx.tenant.id,
      jobId: ctx.job.id,
      stepId: ctx.step.stepId,
      kind: "image",
      network: w.network ?? null,
      itemIndex: i,
      content: { filename: w.filename, postIndex: w.postIndex, alt: w.alt, caption: ILLUSTRATIVE_CAPTION },
    });
    let url = art.mediaUrl;
    if (!url) {
      const img = await ctx.deps.images.generate({ prompt: w.prompt, model, aspectRatio: aspectFor(w.network) });
      await ctx.addCost("image", img.costUsd, img.model);
      url = (await ctx.deps.media.put(ctx.tenant.id, w.filename ?? `${ctx.job.id}-${i}-${hash.slice(0, 8)}.png`, img.png, "image/png")).url;
      await ctx.deps.store.updateArtifact(art.id, { mediaUrl: url });
    }
    const { prompt: _prompt, ...item } = w;
    void _prompt;
    media.push({ ...item, urls: [url], caption: ILLUSTRATIVE_CAPTION });
  }
  return { status: "succeeded", output: { media } };
};
