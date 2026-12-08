import { and, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { requireUser, tenantScope } from "../auth/guards.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { jobs, tenantWorkflows } from "../db/schema.js";
import { notFound } from "../errors.js";
import { readLock, releasedVersions } from "../workflows/lock.js";
import { listVersions, loadTranslation, loadVersion, type LoadedVersion } from "../workflows/loader.js";
import { tenantQuery } from "./shared.js";

const wfId = z.string().regex(/^[a-z][a-z0-9-]*$/);

function tryLoad(id: string, v: number): LoadedVersion | undefined {
  try {
    return loadVersion(config.WORKFLOWS_DIR, id, v);
  } catch {
    return undefined; // an invalid version is reported by workflows:check, not offered in the portal
  }
}

function tryTranslation(id: string) {
  try {
    return loadTranslation(config.WORKFLOWS_DIR, id) ?? undefined;
  } catch {
    return undefined; // an invalid en.yaml is reported by workflows:check; the portal falls back to Spanish
  }
}

export const workflowRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  app.addHook("onRequest", requireUser());

  app.get("/workflows", { schema: { querystring: tenantQuery } }, async (req) => {
    const tenantId = tenantScope(req.auth, req.query.tenantId);
    const lock = readLock(config.WORKFLOWS_DIR);
    const settings = tenantId ? await getDb().select().from(tenantWorkflows).where(eq(tenantWorkflows.tenantId, tenantId)) : [];
    return listVersions(config.WORKFLOWS_DIR).flatMap(({ id, versions }) => {
      const released = new Set(releasedVersions(lock, id));
      const loaded = versions.map((v) => tryLoad(id, v)).filter((l): l is LoadedVersion => !!l);
      const latest = loaded.at(-1);
      if (!latest) return [];
      const tw = settings.find((s) => s.workflowId === id);
      const en = tryTranslation(id);
      return [
        {
          id,
          title: latest.def.title,
          description: latest.def.description ?? null,
          activeVersion: tw?.activeVersion ?? (released.size ? Math.max(...released) : null),
          enabled: tw?.enabled ?? true,
          ...(en && { en }),
          versions: loaded.map((l) => ({
            version: l.def.version,
            title: l.def.title,
            description: l.def.description ?? null,
            released: released.has(l.def.version),
            input: l.def.input,
          })),
        },
      ];
    });
  });

  app.get(
    "/workflows/:id/versions/:v",
    { schema: { params: z.object({ id: wfId, v: z.coerce.number().int().positive() }) } },
    async (req) => {
      const l = tryLoad(req.params.id, req.params.v);
      if (!l) throw notFound("Versión");
      return {
        id: l.def.id,
        version: l.def.version,
        yaml: l.yaml,
        prompts: Object.entries(l.prompts).map(([path, content]) => ({ path, content })),
        notes: l.notes,
      };
    },
  );

  app.get("/workflows/:id/stats", { schema: { params: z.object({ id: wfId }), querystring: tenantQuery } }, async (req) => {
    const tenantId = tenantScope(req.auth, req.query.tenantId);
    const rows = await getDb()
      .select({
        version: jobs.workflowVersion,
        jobs: sql<number>`count(*)::int`,
        decisions: sql<number>`count(a.id)::int`,
        approved: sql<number>`count(a.id) filter (where a.decision = 'approve')::int`,
        edited: sql<number>`count(a.id) filter (where a.decision = 'approve' and a.edits is not null)::int`,
        rejected: sql<number>`count(a.id) filter (where a.decision = 'reject')::int`,
        avgCostUsd: sql<number | null>`(avg(${jobs.totalCostUsd}) filter (where ${jobs.status} in ('succeeded','failed','cancelled','over_budget')))::float8`,
        avgDurationMs: sql<number | null>`(avg(extract(epoch from (${jobs.updatedAt} - ${jobs.createdAt})) * 1000) filter (where ${jobs.status} = 'succeeded'))::float8`,
      })
      .from(jobs)
      // One row per job: its latest approval decision, if any.
      .leftJoin(
        sql`lateral (select ap.id, ap.decision, ap.edits from dsm_approvals ap join dsm_job_steps st on st.id = ap.job_step_id
                     where st.job_id = ${jobs.id} order by ap.created_at desc limit 1) a`,
        sql`true`,
      )
      .where(and(eq(jobs.workflowId, req.params.id), tenantId ? eq(jobs.tenantId, tenantId) : undefined))
      .groupBy(jobs.workflowVersion)
      .orderBy(jobs.workflowVersion);
    const rate = (n: number, d: number) => (d > 0 ? n / d : 0);
    return {
      workflowId: req.params.id,
      versions: rows.map((r) => ({
        version: r.version,
        jobs: r.jobs,
        approvalRate: rate(r.approved, r.decisions),
        editRate: rate(r.edited, r.approved),
        rejectionRate: rate(r.rejected, r.decisions),
        avgCostUsd: r.avgCostUsd,
        avgDurationMs: r.avgDurationMs,
      })),
    };
  });
};
