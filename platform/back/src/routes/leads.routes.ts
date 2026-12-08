import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { assertTenant, requireUser, tenantScope } from "../auth/guards.js";
import { getDb } from "../db/client.js";
import { artifacts, jobs, LEAD_CHANNELS, LEAD_STATUSES, leads } from "../db/schema.js";
import { AppError, notFound } from "../errors.js";
import { dayAfter, range } from "./ops.routes.js";
import { idParams } from "./shared.js";

const PIECE_KINDS = ["social_post", "article"] as const;

const leadWithPiece = {
  lead: leads,
  piece: {
    artifactId: artifacts.id,
    ref: artifacts.ref,
    jobId: artifacts.jobId,
    network: artifacts.network,
    workflowId: jobs.workflowId,
    workflowVersion: jobs.workflowVersion,
  },
};

type Row = { lead: typeof leads.$inferSelect; piece: { artifactId: string | null } & Record<string, unknown> };
const shape = (r: Row) => ({ ...r.lead, piece: r.piece.artifactId ? r.piece : undefined });

export const leadRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  app.addHook("onRequest", requireUser());

  const select = () =>
    getDb()
      .select(leadWithPiece)
      .from(leads)
      .leftJoin(artifacts, and(eq(artifacts.id, leads.artifactId), eq(artifacts.tenantId, leads.tenantId)))
      .leftJoin(jobs, eq(jobs.id, artifacts.jobId));

  app.get("/leads", { schema: { querystring: z.object({ tenantId: z.uuid().optional() }) } }, async (req) => {
    const tenantId = tenantScope(req.auth, req.query.tenantId);
    const rows = await select()
      .where(tenantId ? eq(leads.tenantId, tenantId) : undefined)
      .orderBy(desc(leads.createdAt))
      .limit(500);
    return rows.map(shape);
  });

  app.post(
    "/leads",
    {
      schema: {
        body: z.object({
          tenantId: z.uuid(),
          ref: z.string().trim().min(3).max(20).optional(),
          channel: z.enum(LEAD_CHANNELS),
          contact: z.string().trim().min(1).max(300),
          notes: z.string().max(4000).optional(),
          status: z.enum(LEAD_STATUSES).optional(),
          valueUsd: z.number().nonnegative().nullable().optional(),
        }),
      },
    },
    async (req, reply) => {
      assertTenant(req.auth, req.body.tenantId);
      const db = getDb();
      const ref = req.body.ref?.toUpperCase();
      let artifactId: string | null = null;
      if (ref) {
        // Resolved inside the tenant only: a ref from another tenant does not exist here.
        const [a] = await db
          .select({ id: artifacts.id })
          .from(artifacts)
          .where(and(eq(artifacts.tenantId, req.body.tenantId), eq(artifacts.ref, ref)));
        if (!a) throw new AppError(400, "unknown_ref", `No hay ninguna pieza con la referencia ${ref}`);
        artifactId = a.id;
      }
      const [l] = await db
        .insert(leads)
        .values({ ...req.body, ref: ref ?? null, artifactId, valueUsd: req.body.valueUsd ?? null })
        .returning();
      const [row] = await select().where(eq(leads.id, l!.id));
      return reply.code(201).send(shape(row!));
    },
  );

  app.patch(
    "/leads/:id",
    {
      schema: {
        params: idParams,
        body: z.object({ status: z.enum(LEAD_STATUSES).optional(), notes: z.string().max(4000).optional(), valueUsd: z.number().nonnegative().nullable().optional() }),
      },
    },
    async (req) => {
      const db = getDb();
      const [l] = await db.select().from(leads).where(eq(leads.id, req.params.id));
      if (!l) throw notFound("Contacto");
      assertTenant(req.auth, l.tenantId);
      await db.update(leads).set(req.body).where(eq(leads.id, l.id));
      const [row] = await select().where(eq(leads.id, l.id));
      return shape(row!);
    },
  );

  // Pieces ranked by what they brought (clicks, leads, won value), not engagement.
  app.get("/results", { schema: { querystring: range } }, async (req) => {
    const tenantId = tenantScope(req.auth, req.query.tenantId);
    const { from, to } = req.query;
    const db = getDb();
    const pieces = await db
      .select({
        artifactId: artifacts.id,
        ref: artifacts.ref,
        jobId: artifacts.jobId,
        network: artifacts.network,
        workflowId: jobs.workflowId,
        workflowVersion: jobs.workflowVersion,
        clicks: artifacts.clicks,
        createdAt: artifacts.createdAt,
        jobCost: jobs.totalCostUsd,
        leads: sql<number>`(select count(*) from dsm_leads l where l.artifact_id = ${artifacts.id})::int`,
        wonUsd: sql<number>`(select coalesce(sum(l.value_usd), 0) from dsm_leads l where l.artifact_id = ${artifacts.id} and l.status = 'won')::float8`,
      })
      .from(artifacts)
      .innerJoin(jobs, eq(jobs.id, artifacts.jobId))
      .where(
        and(
          inArray(artifacts.kind, [...PIECE_KINDS]),
          tenantId ? eq(artifacts.tenantId, tenantId) : undefined,
          from ? gte(artifacts.createdAt, new Date(`${from}T00:00:00Z`)) : undefined,
          to ? lt(artifacts.createdAt, dayAfter(to)) : undefined,
        ),
      )
      .orderBy(desc(artifacts.createdAt))
      .limit(2000);

    // A job's cost is split evenly across the pieces it produced.
    const perJob = new Map<string, number>();
    for (const p of pieces) if (p.jobId) perJob.set(p.jobId, (perJob.get(p.jobId) ?? 0) + 1);
    const out = pieces.map(({ jobCost, ...p }) => ({ ...p, clicks: p.clicks ?? 0, costUsd: p.jobId ? jobCost / perJob.get(p.jobId)! : 0 }));
    out.sort((a, b) => b.leads - a.leads || b.clicks - a.clicks);

    const versions = new Map<string, { workflowId: string; version: number; pieces: number; clicks: number; leads: number; wonUsd: number; costUsd: number }>();
    for (const p of out) {
      const k = `${p.workflowId}/v${p.workflowVersion}`;
      const v = versions.get(k) ?? { workflowId: p.workflowId, version: p.workflowVersion, pieces: 0, clicks: 0, leads: 0, wonUsd: 0, costUsd: 0 };
      v.pieces++;
      v.clicks += p.clicks;
      v.leads += p.leads;
      v.wonUsd += p.wonUsd;
      v.costUsd += p.costUsd;
      versions.set(k, v);
    }
    return { pieces: out, versions: [...versions.values()] };
  });
};
