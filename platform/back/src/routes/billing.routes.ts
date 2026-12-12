// Plans, the caller's plan, the admin setting a plan by hand, and API key management (docs/PRODUCT-PLANS.md).
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { PRESENCE_ROLES, isPlatformAdmin, requireRole } from "../auth/guards.js";
import { newApiKey } from "../billing/api-keys.js";
import { entitlementsOf, ownedCompanies } from "../billing/plans.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { apiKeys, memberships, plans, subscriptions, tenants, users } from "../db/schema.js";
import { monthSpendUsd } from "../engine/pg-store.js";
import { AppError, forbidden, notFound, planLimit } from "../errors.js";
import { idParams } from "./shared.js";

const MAX_ACTIVE_KEYS = 20;
const keyView = (k: typeof apiKeys.$inferSelect) => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  scopes: k.scopes,
  companyIds: k.companyIds,
  lastUsedAt: k.lastUsedAt,
  createdAt: k.createdAt,
  revokedAt: k.revokedAt,
  expiresAt: k.expiresAt,
});

export const billingRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  const keyOwners = { onRequest: requireRole("member", "platform_admin") };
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

  // ---------- API keys ----------
  const needApi = async (a: Parameters<typeof entitlementsOf>[0]) => {
    const e = await entitlementsOf(a);
    if (!e.limits.api) throw planLimit(`Tu plan ${e.planName} no incluye la API. Cambia de plan para crear claves.`);
  };

  app.get("/api-keys", keyOwners, async (req) => {
    await needApi(req.auth);
    const rows = await getDb().select().from(apiKeys).where(eq(apiKeys.userId, req.auth.id)).orderBy(desc(apiKeys.createdAt));
    return rows.map(keyView);
  });

  app.post(
    "/api-keys",
    {
      ...keyOwners,
      schema: {
        body: z.object({
          name: z.string().trim().min(1).max(80),
          scopes: z.array(z.enum(["read", "write"])).min(1),
          companyIds: z.array(z.uuid()).optional(),
        }),
      },
    },
    async (req, reply) => {
      await needApi(req.auth);
      const db = getDb();
      const ids = [...new Set(req.body.companyIds ?? [])];
      if (req.body.companyIds) {
        // Each company must be one the caller reaches: a membership, or any company for the platform admin.
        const found = ids.length
          ? await (isPlatformAdmin(req.auth)
              ? db.select({ id: tenants.id }).from(tenants).where(inArray(tenants.id, ids))
              : db.select({ id: memberships.tenantId }).from(memberships).where(and(eq(memberships.userId, req.auth.id), inArray(memberships.tenantId, ids))))
          : [];
        if (found.length !== ids.length) throw forbidden();
      }
      const [active] = await db.select({ n: count() }).from(apiKeys).where(and(eq(apiKeys.userId, req.auth.id), isNull(apiKeys.revokedAt)));
      if ((active?.n ?? 0) >= MAX_ACTIVE_KEYS) throw new AppError(409, "too_many_keys", `Ya tienes ${MAX_ACTIVE_KEYS} claves activas. Revoca alguna para crear otra.`);
      const k = newApiKey();
      const scopes = req.body.scopes.includes("write") ? (["read", "write"] as const) : (["read"] as const);
      const [row] = await db
        .insert(apiKeys)
        .values({ userId: req.auth.id, name: req.body.name, prefix: k.prefix, keyHash: k.hash, scopes: [...scopes], companyIds: req.body.companyIds ? ids : null })
        .returning();
      return reply.code(201).send({ key: keyView(row!), secret: k.secret });
    },
  );

  // Revoking stays allowed after a downgrade, so a user can always switch a key off.
  app.delete("/api-keys/:id", { ...keyOwners, schema: { params: idParams } }, async (req, reply) => {
    const rows = await getDb()
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, req.params.id), eq(apiKeys.userId, req.auth.id), isNull(apiKeys.revokedAt)))
      .returning({ id: apiKeys.id });
    if (!rows.length) throw notFound("Clave");
    return reply.code(204).send();
  });
};
