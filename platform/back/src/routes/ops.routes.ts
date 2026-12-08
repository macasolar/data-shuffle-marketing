import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { requireRole, requireUser, tenantScope } from "../auth/guards.js";
import { getDb, getPool } from "../db/client.js";
import { costs, jobs, llmCalls, settings, workers } from "../db/schema.js";

// A worker silent for this long is shown as stuck (it beats every 10 s).
const STUCK_MS = 60_000;

const range = z.object({
  tenantId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(), // inclusive
});

const dayAfter = (d: string) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x;
};

export const opsRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app, opts) => {
  app.get("/health", async () => {
    await getPool().query("select 1");
    return { ok: true };
  });

  app.get("/live", { onRequest: requireRole("platform_admin") }, async () => {
    const db = getDb();
    const now = Date.now();
    const ws = await db.select().from(workers).orderBy(desc(workers.lastHeartbeat));
    const [paused] = await db.select().from(settings).where(eq(settings.key, "paused"));
    return {
      workers: ws.map((w) => ({ ...w, stuck: now - w.lastHeartbeat.getTime() > STUCK_MS })),
      queues: await opts.queueStats(),
      running: await db.select().from(jobs).where(eq(jobs.status, "running")).orderBy(desc(jobs.updatedAt)),
      paused: paused?.value === true,
    };
  });

  app.get(
    "/costs",
    { onRequest: requireUser(), schema: { querystring: range.extend({ groupBy: z.enum(["day", "workflow", "model"]).default("day") }) } },
    async (req) => {
      const tenantId = tenantScope(req.auth, req.query.tenantId);
      const { from, to, groupBy } = req.query;
      const db = getDb();
      let rows: { key: string; amountUsd: number; jobs?: number; tokensIn?: number; tokensOut?: number }[];
      if (groupBy === "model") {
        rows = await db
          .select({
            key: llmCalls.model,
            amountUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}), 0)::float8`,
            jobs: sql<number>`count(distinct ${llmCalls.jobId})::int`,
            tokensIn: sql<number>`coalesce(sum(${llmCalls.tokensIn}), 0)::int`,
            tokensOut: sql<number>`coalesce(sum(${llmCalls.tokensOut}), 0)::int`,
          })
          .from(llmCalls)
          .where(
            and(
              tenantId ? eq(llmCalls.tenantId, tenantId) : undefined,
              from ? gte(llmCalls.createdAt, new Date(`${from}T00:00:00Z`)) : undefined,
              to ? lt(llmCalls.createdAt, dayAfter(to)) : undefined,
            ),
          )
          .groupBy(llmCalls.model)
          .orderBy(llmCalls.model);
      } else {
        // Days are Panama days.
        const key = groupBy === "day" ? sql<string>`to_char(${costs.createdAt} at time zone 'America/Panama', 'YYYY-MM-DD')` : sql<string>`coalesce(${jobs.workflowId}, '(sin flujo)')`;
        rows = await db
          .select({
            key,
            amountUsd: sql<number>`sum(${costs.amountUsd})::float8`,
            jobs: sql<number>`count(distinct ${costs.jobId})::int`,
          })
          .from(costs)
          .leftJoin(jobs, eq(jobs.id, costs.jobId))
          .where(
            and(
              tenantId ? eq(costs.tenantId, tenantId) : undefined,
              from ? gte(costs.createdAt, new Date(`${from}T00:00:00Z`)) : undefined,
              to ? lt(costs.createdAt, dayAfter(to)) : undefined,
            ),
          )
          .groupBy(key)
          .orderBy(key);
      }
      return { groupBy, totalUsd: rows.reduce((a, r) => a + r.amountUsd, 0), rows };
    },
  );
};

export { range, dayAfter };
