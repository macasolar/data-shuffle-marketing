import { SocialPostsOutput, WeeklyPlanOutput, type SocialPost } from "../../workflows/schemas.js";
import { panamaToday } from "../../workflows/template.js";
import { buildLink, campaignOf, finalCopy } from "../links.js";
import { StepError, type StepContext, type StepHandler } from "../types.js";
import { ScheduledWithoutIdError } from "../../connectors/types.js";
import { requireNoWrittenUrls } from "./check.js";
import { brandIdOf, contentHash, defOf, freshArtifact, mediaFor, requireApproved, targetOutput } from "./util.js";

const TIMEZONE = "America/Panama";
// Used only when Metricool has no best time for that network and day.
const FALLBACK_HOUR = "09:00:00-05:00";

export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Slot dates from a weekly plan that ran before this step (posts[i] pairs with slots[i]), if any. */
function planDates(ctx: StepContext): string[] | undefined {
  for (const s of [...ctx.steps].reverse()) {
    if (s.position >= ctx.step.position || s.status !== "succeeded") continue;
    const plan = WeeklyPlanOutput.safeParse(s.output);
    if (plan.success) return plan.data.slots.map((x) => x.date);
  }
  return undefined;
}

/**
 * When a piece goes out: its plan slot's day in a weekly batch, otherwise the next week starting
 * `daysAhead` days out. Within that window, Metricool's best time for the network.
 */
async function publishAt(ctx: StepContext, q: { i: number; network: SocialPost["network"]; brandId: string; daysAhead: number; slots?: string[] }) {
  const earliest = addDays(panamaToday(ctx.deps.now()), q.daysAhead);
  let from = earliest;
  let to = addDays(earliest, 6);
  if (q.slots) {
    const day = q.slots[q.i];
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new StepError(`la pieza ${q.i + 1} no tiene fecha en el plan`);
    if (day < earliest) throw new StepError(`la pieza ${q.i + 1} cae el ${day}: se programa con al menos ${q.daysAhead} días de margen`);
    from = to = day;
  }
  const best = await ctx.deps.metricool(ctx.tenant.id, "read").bestTime({ brandId: q.brandId, network: q.network, from, to, timezone: TIMEZONE });
  if (best && best.slice(0, 10) >= from && best.slice(0, 10) <= to) return best;
  return `${from}T${FALLBACK_HOUR}`;
}

// No double posting: the artifact is marked `sending` before the call and gets the Metricool id right after.
// A step that finds `sending` (a crash or timeout in between) looks the post up in Metricool; when it is not
// found, or Metricool answered without a readable id, the artifact goes to needs_attention and the job stops for a
// person. A retry by that person (after checking Metricool) looks once more and only then sends.
export const metricoolSchedule: StepHandler = async (ctx) => {
  const def = defOf(ctx, "metricool-schedule");
  requireApproved(ctx, def.target);
  const parsed = SocialPostsOutput.safeParse(await targetOutput(ctx, def.target));
  if (!parsed.success) throw new StepError(`metricool-schedule needs SocialPostsOutput from "${def.target}"`);
  // Hard gate, whatever the workflow's check steps list: the model never writes a URL.
  await requireNoWrittenUrls(ctx, parsed.data, "SocialPostsOutput");
  const brandId = brandIdOf(ctx);
  const mode = ctx.tenant.settings.metricool?.mode ?? "draft";
  const media = mediaFor(ctx, def.target);
  const client = ctx.deps.metricool(ctx.tenant.id, "write");
  const slots = planDates(ctx);
  if (slots && slots.length < parsed.data.posts.length) throw new StepError("hay más piezas que espacios en el plan");
  const scheduled = [];
  const superseded = [];

  for (const [i, post] of parsed.data.posts.entries()) {
    const mediaUrls = media.filter((m) => m.postIndex === i).flatMap((m) => m.urls);
    if (post.network === "instagram" && !mediaUrls.length) throw new StepError(`la pieza ${i + 1} es de Instagram y no tiene imagen`);
    const fresh = await freshArtifact(ctx, i, contentHash({ post, mediaUrls }), {
      tenantId: ctx.tenant.id,
      jobId: ctx.job.id,
      stepId: ctx.step.stepId,
      kind: "social_post",
      network: post.network,
      itemIndex: i,
      content: post,
      // The ref already printed on the piece's rendered image, when there is one.
      ref: media.find((m) => m.postIndex === i && m.ref)?.ref,
    });
    const art = fresh.art;
    // An older version of this piece already sent: listed so the reviewer cancels it in Metricool.
    if (fresh.superseded?.externalId || fresh.superseded?.status === "needs_attention") superseded.push({ postIndex: i, ...fresh.superseded });
    if (art.status === "scheduled" && art.externalId) {
      scheduled.push({ postIndex: i, network: post.network, ref: art.ref, externalId: art.externalId, publishAt: (art.content as { publishAt?: string }).publishAt });
      continue;
    }
    // An empty linkTarget or "whatsapp" leads to WhatsApp, with the ref in the message.
    const link = buildLink({
      linkTarget: post.linkTarget,
      settings: ctx.tenant.settings,
      network: post.network,
      campaign: campaignOf(ctx.job.workflowId, ctx.job.workflowVersion),
      ref: art.ref,
    });
    const copy = finalCopy(post, { link, ref: art.ref, settings: ctx.tenant.settings });
    // A retry after a crash reuses the time already chosen, so the lookup below matches.
    const saved = (art.content as { publishAt?: string }).publishAt;
    const when = saved ?? (await publishAt(ctx, { i, network: post.network, brandId, daysAhead: def.days_ahead, slots }));
    const content = { ...(art.content as object), finalText: copy.text, finalFirstComment: copy.firstComment, link, publishAt: when };

    let externalId: string | undefined;
    if (art.status === "sending" || art.status === "needs_attention") {
      const day = when.slice(0, 10);
      const existing = await client.getScheduledPosts({ brandId, from: day, to: day });
      // By the piece's ref when Metricool returns the text, else by the exact text.
      externalId = existing.find((p) => p.network === post.network && ((!!p.text && p.text.includes(art.ref)) || p.text.trim() === copy.text.trim()))?.id;
      if (!externalId && art.status === "sending") {
        await ctx.deps.store.updateArtifact(art.id, { status: "needs_attention", content });
        throw new StepError(stopMessage(i, "quedó a medio enviar"));
      }
    }
    if (!externalId) {
      await ctx.deps.store.updateArtifact(art.id, { status: "sending", mediaUrl: mediaUrls[0] ?? null, content });
      try {
        externalId = (
          await client.schedulePost({ brandId, network: post.network, text: copy.text, firstComment: copy.firstComment, publishAt: when, timezone: TIMEZONE, mediaUrls, mode })
        ).id;
      } catch (e) {
        if (!(e instanceof ScheduledWithoutIdError)) throw e; // left at `sending`: the next run looks it up first
        await ctx.deps.store.updateArtifact(art.id, { status: "needs_attention" });
        throw new StepError(stopMessage(i, "fue aceptada por Metricool sin devolver su id"));
      }
    }
    await ctx.deps.store.updateArtifact(art.id, { status: "scheduled", externalId });
    scheduled.push({ postIndex: i, network: post.network, ref: art.ref, externalId, publishAt: when });
  }
  return { status: "succeeded", output: superseded.length ? { mode, scheduled, superseded } : { mode, scheduled } };
};

const stopMessage = (i: number, what: string) =>
  `la pieza ${i + 1} ${what}: revise Metricool. Si la pieza ya está, cancele este trabajo; si no está, reintente y se enviará`;
