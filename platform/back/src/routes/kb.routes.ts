import { and, desc, eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { assertTenantAdmin, requireUser, tenantScope } from "../auth/guards.js";
import { getDb } from "../db/client.js";
import { kbProposals } from "../db/schema.js";
import { AppError, notFound } from "../errors.js";
import { panamaToday } from "../workflows/template.js";
import { idParams } from "./shared.js";

export const kbRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  app.addHook("onRequest", requireUser());

  app.get(
    "/kb/proposals",
    { schema: { querystring: z.object({ tenantId: z.uuid().optional(), status: z.enum(["proposed", "confirmed", "rejected"]).optional() }) } },
    async (req) => {
      const tenantId = tenantScope(req.auth, req.query.tenantId);
      return getDb()
        .select()
        .from(kbProposals)
        .where(and(tenantId ? eq(kbProposals.tenantId, tenantId) : undefined, req.query.status ? eq(kbProposals.status, req.query.status) : undefined))
        .orderBy(desc(kbProposals.createdAt))
        .limit(500);
    },
  );

  // Only a person confirms. The worker then writes the confirmed entry to the knowledge base (kbSync).
  app.post(
    "/kb/proposals/:id/decision",
    {
      schema: {
        params: idParams,
        // kind is required to confirm: it decides how long the fact stays usable (price 90 days, legal 180).
        body: z.object({ decision: z.enum(["confirm", "reject"]), kind: z.enum(["price", "legal", "general"]).optional() }),
      },
    },
    async (req) => {
      const db = getDb();
      const [p] = await db.select().from(kbProposals).where(eq(kbProposals.id, req.params.id));
      if (!p) throw notFound("Propuesta");
      assertTenantAdmin(req.auth, p.tenantId);
      if (p.status !== "proposed") throw new AppError(409, "conflict", "Esta propuesta ya fue decidida");
      const confirm = req.body.decision === "confirm";
      if (confirm && !req.body.kind) throw new AppError(400, "bad_request", "Indique el tipo del dato (precio, legal o general) para confirmarlo");
      const [row] = await db
        .update(kbProposals)
        .set({
          status: confirm ? "confirmed" : "rejected",
          decidedBy: req.auth.id,
          ...(confirm ? { kind: req.body.kind, confirmedAt: panamaToday() } : {}),
        })
        .where(and(eq(kbProposals.id, p.id), eq(kbProposals.status, "proposed")))
        .returning();
      return row;
    },
  );
};
