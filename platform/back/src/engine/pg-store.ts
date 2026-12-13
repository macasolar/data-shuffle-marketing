// The engine's Store on Postgres (drizzle). Every read of tenant data filters by the tenant or the job.
import { and, asc, avg, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import {
  approvals,
  artifacts,
  costs,
  jobs,
  jobSteps,
  kbEntryStats,
  kbEvals,
  kbProposals,
  llmCalls,
  modelPrices,
  settings,
  tenants,
  tenantWorkflows,
  users,
  workers,
} from "../db/schema.js";
import { newRef } from "./links.js";
import type { Artifact, Job, Step, Store, Tenant } from "./types.js";
import { onJobStatus } from "../webhooks/webhooks.js";

const isUniqueViolation = (e: unknown): boolean =>
  typeof e === "object" && e !== null && (("code" in e && e.code === "23505") || ("cause" in e && isUniqueViolation(e.cause)));

/** What a user's jobs cost this calendar month (UTC), across companies. */
export async function monthSpendUsd(db: Db, userId: string, now: Date): Promise<number> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [r] = await db
    .select({ total: sql<string | null>`sum(${costs.amountUsd})` })
    .from(costs)
    .innerJoin(jobs, eq(jobs.id, costs.jobId))
    .where(and(eq(jobs.createdBy, userId), gte(costs.createdAt, start)));
  return Number(r?.total ?? 0);
}

export function createPgStore(db: Db): Store {
  return {
    async getTenant(id) {
      const [t] = await db.select().from(tenants).where(eq(tenants.id, id));
      return t as Tenant | undefined;
    },
    async isGloballyPaused() {
      const [row] = await db.select().from(settings).where(eq(settings.key, "paused"));
      return row?.value === true;
    },
    async getTenantWorkflow(tenantId, workflowId) {
      const [row] = await db
        .select()
        .from(tenantWorkflows)
        .where(and(eq(tenantWorkflows.tenantId, tenantId), eq(tenantWorkflows.workflowId, workflowId)));
      return row ? { activeVersion: row.activeVersion, enabled: row.enabled } : undefined;
    },

    async insertJob(job, steps) {
      return db.transaction(async (tx) => {
        const [j] = await tx.insert(jobs).values(job).returning();
        await tx.insert(jobSteps).values(steps.map((s, position) => ({ jobId: j!.id, position, stepId: s.stepId, kind: s.kind })));
        return j as Job;
      });
    },
    async getJob(id) {
      const [j] = await db.select().from(jobs).where(eq(jobs.id, id));
      return j as Job | undefined;
    },
    async updateJob(id, patch) {
      await db.update(jobs).set({ ...patch, updatedAt: new Date() }).where(eq(jobs.id, id));
      if (patch.status) void onJobStatus(id, patch.status);
    },
    async addJobCost(jobId, usd) {
      await db
        .update(jobs)
        .set({ totalCostUsd: sql`${jobs.totalCostUsd} + ${usd}`, updatedAt: new Date() })
        .where(eq(jobs.id, jobId));
    },
    async jobsToWake() {
      const rows = await db
        .select({ id: jobs.id })
        .from(jobs)
        .where(inArray(jobs.status, ["queued", "waiting_budget", "running"]))
        .orderBy(asc(jobs.createdAt));
      return rows.map((r) => r.id);
    },

    async listSteps(jobId) {
      return (await db.select().from(jobSteps).where(eq(jobSteps.jobId, jobId)).orderBy(asc(jobSteps.position))) as Step[];
    },
    async claimStep(stepRowId, workerId) {
      const rows = await db
        .update(jobSteps)
        .set({ status: "running", attempt: sql`${jobSteps.attempt} + 1`, workerId, startedAt: new Date(), error: null })
        .where(and(eq(jobSteps.id, stepRowId), eq(jobSteps.status, "pending")))
        .returning({ id: jobSteps.id });
      if (rows.length) await db.update(workers).set({ currentStepId: stepRowId }).where(eq(workers.id, workerId));
      return rows.length > 0;
    },
    async updateStep(stepRowId, patch) {
      await db.update(jobSteps).set(patch).where(eq(jobSteps.id, stepRowId));
      if (patch.status && patch.status !== "running") {
        await db.update(workers).set({ currentStepId: null }).where(eq(workers.currentStepId, stepRowId));
      }
    },
    async stuckSteps(seconds) {
      const rows = await db
        .select({ step: jobSteps })
        .from(jobSteps)
        .leftJoin(workers, eq(workers.id, jobSteps.workerId))
        .where(
          and(
            eq(jobSteps.status, "running"),
            sql`coalesce(${workers.lastHeartbeat}, ${jobSteps.startedAt}) < now() - make_interval(secs => ${seconds})`,
          ),
        );
      return rows.map((r) => r.step as Step);
    },

    async latestApproval(stepRowId) {
      const [a] = await db.select().from(approvals).where(eq(approvals.jobStepId, stepRowId)).orderBy(desc(approvals.createdAt)).limit(1);
      return a;
    },
    async insertApproval(a) {
      await db.insert(approvals).values(a);
    },

    async monthSpend(tenantId, now) {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const [r] = await db
        .select({ total: sql<string | null>`sum(${costs.amountUsd})` })
        .from(costs)
        .where(and(eq(costs.tenantId, tenantId), gte(costs.createdAt, start)));
      return Number(r?.total ?? 0);
    },
    async memberMonthSpend(userId, now) {
      const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
      if (u?.role !== "member") return null;
      return monthSpendUsd(db, userId, now);
    },
    async avgJobCost(workflowId) {
      const [r] = await db
        .select({ avg: avg(jobs.totalCostUsd), n: count() })
        .from(jobs)
        .where(and(eq(jobs.workflowId, workflowId), eq(jobs.status, "succeeded")));
      return r && r.n > 0 && r.avg != null ? Number(r.avg) : null;
    },
    async runningJobs(tenantId) {
      const [r] = await db
        .select({ n: count() })
        .from(jobs)
        .where(and(eq(jobs.tenantId, tenantId), eq(jobs.status, "running")));
      return r?.n ?? 0;
    },

    async prices(provider, model) {
      const rows = await db
        .select()
        .from(modelPrices)
        .where(and(eq(modelPrices.provider, provider), eq(modelPrices.model, model)));
      return rows.map((r) => ({ ...r, validFrom: String(r.validFrom) }));
    },
    async recordLlmCall(row) {
      await db.insert(llmCalls).values(row);
    },
    async addCost(row) {
      await db.insert(costs).values(row);
    },

    async findArtifact(jobId, stepId, itemIndex) {
      const [a] = await db
        .select()
        .from(artifacts)
        .where(and(eq(artifacts.jobId, jobId), eq(artifacts.stepId, stepId), eq(artifacts.itemIndex, itemIndex)));
      return a as Artifact | undefined;
    },
    async insertArtifact(a) {
      // A ref collision inside the tenant is rare; try a few fresh codes. A given ref (already printed
      // on the piece's image) is never swapped: its collision fails the step instead.
      for (let i = 0; ; i++) {
        try {
          const [row] = await db
            .insert(artifacts)
            .values({ ...a, ref: a.ref ?? newRef(), status: a.status ?? "pending", mediaUrl: a.mediaUrl ?? null })
            .returning();
          return row as Artifact;
        } catch (e) {
          if (a.ref || i >= 4 || !isUniqueViolation(e)) throw e;
        }
      }
    },
    async updateArtifact(id, patch) {
      await db.update(artifacts).set(patch).where(eq(artifacts.id, id));
    },
    async setClicks(tenantId, externalId, clicks) {
      await db
        .update(artifacts)
        .set({ clicks })
        .where(and(eq(artifacts.tenantId, tenantId), eq(artifacts.externalId, externalId)));
    },

    async piecesByExternalIds(tenantId, externalIds) {
      if (!externalIds.length) return [];
      const rows = await db
        .select({
          externalId: artifacts.externalId,
          ref: artifacts.ref,
          content: artifacts.content,
          leads: sql<number>`(select count(*) from dsm_leads l where l.artifact_id = ${artifacts.id})::int`,
        })
        .from(artifacts)
        .where(and(eq(artifacts.tenantId, tenantId), inArray(artifacts.externalId, externalIds)));
      return rows.map((r) => ({ ...r, externalId: r.externalId! }));
    },
    async insertKbProposals(rows) {
      await db.insert(kbProposals).values(rows);
    },
    async insertKbEval(row) {
      await db.insert(kbEvals).values(row);
    },
    async bumpEntryStats(tenantId, entryIds, field) {
      if (!entryIds.length) return;
      await db
        .insert(kbEntryStats)
        .values(entryIds.map((entryId) => ({ tenantId, entryId, [field]: 1 })))
        .onConflictDoUpdate({
          target: [kbEntryStats.tenantId, kbEntryStats.entryId],
          set: { [field]: sql`${kbEntryStats[field]} + 1` },
        });
    },
  };
}
