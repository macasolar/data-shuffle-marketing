import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { assertTenant, isMember, isPlatformAdmin, PRESENCE_ROLES, requireRole, tenantScope } from "../auth/guards.js";
import { requireAi } from "../billing/plans.js";
import { getDb } from "../db/client.js";
import { approvals, artifacts, JOB_STATUSES, jobs, jobSteps, llmCalls } from "../db/schema.js";
import { cancel, createJob, decide, retry } from "../engine/engine.js";
import { forbidden, notFound } from "../errors.js";
import { idParams } from "./shared.js";

const PAGE = 200;
/** The only workflows a member may run or read: the AI drafts, task help and plan of the online presence guide. */
export const MEMBER_WORKFLOWS = ["presence-fields", "presence-plan", "presence-task"];
const memberMay = (workflowId: string) => MEMBER_WORKFLOWS.includes(workflowId);

export const jobRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app, opts) => {
  app.addHook("onRequest", requireRole(...PRESENCE_ROLES));

  /** The job, after checking the caller may see its tenant (and, for a member, that it is a presence draft). */
  async function ownJob(auth: Parameters<typeof assertTenant>[0], id: string) {
    const [job] = await getDb().select().from(jobs).where(eq(jobs.id, id));
    if (!job) throw notFound("Trabajo");
    assertTenant(auth, job.tenantId);
    if (isMember(auth) && !memberMay(job.workflowId)) throw forbidden();
    return job;
  }
  /** Approving, retrying and cancelling belong to the marketing area. */
  const notMember = (auth: Parameters<typeof assertTenant>[0]) => {
    if (isMember(auth)) throw forbidden();
  };

  app.post(
    "/jobs",
    {
      schema: {
        body: z.object({
          tenantId: z.uuid(),
          workflowId: z.string().regex(/^[a-z][a-z0-9-]*$/),
          version: z.number().int().positive().optional(),
          input: z.record(z.string(), z.unknown()),
          // Platform admin only: run a version not yet in workflows/LOCK.json.
          allowUnreleased: z.boolean().optional(),
        }),
      },
    },
    async (req, reply) => {
      assertTenant(req.auth, req.body.tenantId);
      if (isMember(req.auth) && !memberMay(req.body.workflowId)) throw forbidden();
      if (isMember(req.auth)) await requireAi(req.auth, req.body.tenantId);
      const allowUnreleased = req.body.allowUnreleased === true && isPlatformAdmin(req.auth);
      const job = await createJob(opts.deps(), { ...req.body, allowUnreleased, userId: req.auth.id });
      return reply.code(201).send(job);
    },
  );

  app.get(
    "/jobs",
    { schema: { querystring: z.object({ tenantId: z.uuid().optional(), status: z.enum(JOB_STATUSES).optional() }) } },
    async (req) => {
      const tenantId = tenantScope(req.auth, req.query.tenantId);
      return getDb()
        .select()
        .from(jobs)
        .where(
          and(
            tenantId ? eq(jobs.tenantId, tenantId) : undefined,
            req.query.status ? eq(jobs.status, req.query.status) : undefined,
            isMember(req.auth) ? inArray(jobs.workflowId, MEMBER_WORKFLOWS) : undefined,
          ),
        )
        .orderBy(desc(jobs.createdAt))
        .limit(PAGE);
    },
  );

  app.get("/jobs/:id", { schema: { params: idParams } }, async (req) => {
    const job = await ownJob(req.auth, req.params.id);
    const db = getDb();
    const stepRows = await db.select().from(jobSteps).where(eq(jobSteps.jobId, job.id)).orderBy(asc(jobSteps.position));
    let defs: { id: string; target?: string }[] = [];
    try {
      defs = opts.deps().loadWorkflow(job.workflowId, job.workflowVersion).def.steps;
    } catch {
      // the version folder is gone or invalid: steps are still shown, without targets
    }
    const steps = stepRows.map((s) => {
      const target = defs.find((d) => d.id === s.stepId)?.target;
      const { position: _p, jobId: _j, ...rest } = s;
      void _p;
      void _j;
      return target ? { ...rest, target } : rest;
    });
    const calls = await db.select().from(llmCalls).where(eq(llmCalls.jobId, job.id)).orderBy(asc(llmCalls.createdAt));
    // Prompts and responses are for the platform admin only.
    const full = isPlatformAdmin(req.auth);
    const llm = calls.map((c) => ({
      id: c.id,
      stepId: c.stepId,
      provider: c.provider,
      model: c.model,
      promptPath: c.promptPath,
      promptHash: c.promptHash,
      tokensIn: c.tokensIn,
      tokensOut: c.tokensOut,
      costUsd: c.costUsd,
      latencyMs: c.latencyMs,
      createdAt: c.createdAt,
      ...(full ? { prompt: c.prompt, response: c.response } : {}),
    }));
    const arts = await db
      .select({
        id: artifacts.id,
        stepId: artifacts.stepId,
        kind: artifacts.kind,
        network: artifacts.network,
        content: artifacts.content,
        mediaUrl: artifacts.mediaUrl,
        externalId: artifacts.externalId,
        status: artifacts.status,
        ref: artifacts.ref,
        createdAt: artifacts.createdAt,
      })
      .from(artifacts)
      .where(and(eq(artifacts.jobId, job.id), eq(artifacts.tenantId, job.tenantId)))
      .orderBy(asc(artifacts.createdAt));
    const stepIds = stepRows.map((s) => s.id);
    const appr = stepIds.length
      ? (await db.select().from(approvals).where(inArray(approvals.jobStepId, stepIds)).orderBy(asc(approvals.createdAt))).map((a) => ({
          ...a,
          stepId: stepRows.find((s) => s.id === a.jobStepId)?.stepId ?? null,
        }))
      : [];
    return { job, steps, llmCalls: llm, artifacts: arts, approvals: appr };
  });

  app.post(
    "/jobs/:id/steps/:stepId/decision",
    {
      schema: {
        params: z.object({ id: z.uuid(), stepId: z.string().min(1).max(100) }),
        body: z.object({ decision: z.enum(["approve", "reject"]), edits: z.unknown().optional(), comment: z.string().max(4000).optional() }),
      },
    },
    async (req, reply) => {
      notMember(req.auth);
      await ownJob(req.auth, req.params.id);
      await decide(opts.deps(), { jobId: req.params.id, stepId: req.params.stepId, ...req.body, userId: req.auth.id });
      return reply.code(204).send();
    },
  );

  app.post(
    "/jobs/:id/retry",
    { schema: { params: idParams, body: z.object({ fromStepId: z.string().min(1).max(100).optional() }).optional() } },
    async (req, reply) => {
      notMember(req.auth);
      await ownJob(req.auth, req.params.id);
      await retry(opts.deps(), req.params.id, req.body?.fromStepId);
      return reply.code(204).send();
    },
  );

  app.post("/jobs/:id/cancel", { schema: { params: idParams } }, async (req, reply) => {
    notMember(req.auth);
      await ownJob(req.auth, req.params.id);
    await cancel(opts.deps(), req.params.id);
    return reply.code(204).send();
  });
};
