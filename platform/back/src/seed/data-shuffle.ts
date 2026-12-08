// Customer 1 (Data-Shuffle): its tenant settings and its starting knowledge, read from the repo's facts/.
// Used by `npm run seed:tenant` (src/seed-tenant.ts). Nothing here is a guess: the WhatsApp number and the
// site come from facts/company.md, the Metricool brand id from docs/PLATFORM-PLAN.md, the website repo from
// website-data-shuffle's git remote.
import { and, eq } from "drizzle-orm";
import type { FactRecord, KnowledgeBase } from "../connectors/types.js";
import type { Db } from "../db/client.js";
import { kbProposals, tenants, type TenantSettings } from "../db/schema.js";

export const DATA_SHUFFLE = { slug: "data-shuffle", name: "Data-Shuffle" };

/** "- WhatsApp: **+507 6105-0982**" and "- Sitio web: https://..." from facts/company.md. */
export function dataShuffleSettings(companyMd: string): TenantSettings {
  const whatsapp = /^-\s*WhatsApp:\s*\*\*(.+?)\*\*/m.exec(companyMd)?.[1]?.trim();
  const siteUrl = /^-\s*Sitio web:\s*(https:\/\/\S+)/m.exec(companyMd)?.[1]?.trim();
  if (!whatsapp || !siteUrl) throw new Error("facts/company.md has no WhatsApp or Sitio web line");
  return {
    siteUrl,
    domains: [new URL(siteUrl).hostname],
    whatsapp, // shown as is on the v2 images; links keep only its digits
    // Draft until José decides on review mode (it needs settings.metricool.reviewers and a Metricool team plan).
    metricool: { brandId: "7655806", mode: "draft" },
    // baseBranch: master is the plan's recommendation; the decision is still open (PLATFORM-PLAN.md, "Decisions still open").
    site: { kind: "github", owner: "macasolar", repo: "web-data-shuffle", baseBranch: "master", tokenEnv: "GITHUB_TOKEN_DATA_SHUFFLE" },
  };
}

/** Creates the tenant once. An existing one is returned untouched, so later edits in the portal survive a re-run. */
export async function ensureTenant(db: Db, settings: TenantSettings) {
  const [created] = await db
    .insert(tenants)
    .values({ ...DATA_SHUFFLE, settings, monthlyLimitUsd: null })
    .onConflictDoNothing({ target: tenants.slug })
    .returning();
  if (created) return { tenant: created, created: true };
  const [existing] = await db.select().from(tenants).where(eq(tenants.slug, DATA_SHUFFLE.slug));
  return { tenant: existing!, created: false };
}

/**
 * Loads facts into the knowledge base, each one once. Every fact gets a dsm_kb_proposals row: confirmed ones
 * with the KB entry id (so a re-run skips them), pending or undated ones as `proposed` for a person to confirm.
 */
export async function loadFacts(db: Db, kb: KnowledgeBase, tenantId: string, facts: FactRecord[]) {
  const counts = { confirmed: 0, proposed: 0, skipped: 0 };
  for (const f of facts) {
    const [seen] = await db
      .select({ id: kbProposals.id })
      .from(kbProposals)
      .where(and(eq(kbProposals.tenantId, tenantId), eq(kbProposals.source, f.source), eq(kbProposals.content, f.content)))
      .limit(1);
    if (seen) {
      counts.skipped++;
      continue;
    }
    if (f.pendingConfirmation || !f.confirmedAt) {
      await db.insert(kbProposals).values({ tenantId, source: f.source, content: f.content, reason: "facts/: por confirmar o sin fecha de confirmación" });
      counts.proposed++;
      continue;
    }
    // shortcut: a crash between these two lines leaves a KB entry with no row, so a re-run adds it twice; delete the duplicate by hand if it happens.
    const { id } = await kb.addConfirmed(tenantId, { content: f.content, source: f.source, kind: f.kind, topic: f.topic, confirmedAt: f.confirmedAt });
    await db.insert(kbProposals).values({ tenantId, source: f.source, content: f.content, reason: "importado de facts/", status: "confirmed", kbEntryId: id });
    counts.confirmed++;
  }
  return counts;
}
