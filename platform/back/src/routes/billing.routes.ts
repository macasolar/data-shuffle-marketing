// Plans, the caller's plan and the admin setting a plan by hand (docs/PRODUCT-PLANS.md). API keys live in company-api.routes.ts.
import { and, asc, eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { PRESENCE_ROLES, requireRole } from "../auth/guards.js";
import { entitlementsOf, ownedCompanies } from "../billing/plans.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { plans, subscriptions, users } from "../db/schema.js";
import { monthSpendUsd } from "../engine/pg-store.js";
import { notFound } from "../errors.js";
import { idParams } from "./shared.js";

export const billingRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  const admin = { onRequest: requireRole("platform_admin") };

  app.get("/plans", async () => getDb().select().from(plans).orderBy(asc(plans.sort)));

  app.get("/me/plan", { onRequest: requireRole(...PRESENCE_ROLES) }, async (req) => {
    const e = await entitlementsOf(req.auth);
    return {
      ...e,
      usage: {
        companies: await ownedCompanies(req.auth.id),
        aiSpentUsd: await monthSpendUsd(getDb(), req.auth.id, new Date()),
        aiLimitUsd: req.auth.role === "member" ? config.MEMBER_MONTHLY_LIMIT_USD : null,
      },
    };
  });

  app.put("/admin/members/:id/plan", { ...admin, schema: { params: idParams, body: z.object({ planId: z.string().min(1).max(40) }) } }, async (req) => {
    const db = getDb();
    const [p] = await db.select({ id: plans.id }).from(plans).where(eq(plans.id, req.body.planId));
    const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, req.params.id), eq(users.role, "member")));
    if (!p || !u) throw notFound(p ? "Usuario" : "Plan");
    const set = { planId: p.id, status: "active", provider: "manual", updatedAt: new Date() };
    await db.insert(subscriptions).values({ userId: u.id, ...set }).onConflictDoUpdate({ target: subscriptions.userId, set });
    return { userId: u.id, planId: p.id };
  });
};
