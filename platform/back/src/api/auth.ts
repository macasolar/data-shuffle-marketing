// API key auth for /api/v1 and /api/mcp: "Authorization: Bearer dsk_live_...", the key's plan, and its daily quota.
import { eq, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { entitlementsOf, ownerOf } from "../billing/plans.js";
import { hashKey } from "../billing/api-keys.js";
import { getDb } from "../db/client.js";
import { apiKeys, apiUsage, users } from "../db/schema.js";
import { AppError, planLimit } from "../errors.js";
import { type KeyCtx, WIZARD_DAILY_REQUESTS } from "./service.js";

declare module "fastify" {
  interface FastifyRequest {
    key: KeyCtx;
  }
}

const bearer = (req: FastifyRequest) => /^Bearer (dsk_live_\S+)$/.exec(req.headers.authorization ?? "")?.[1];
const bad = () => new AppError(401, "unauthorized", "Clave de API inválida, vencida o revocada");

/** Rate-limit bucket: the key's visible prefix (12 chars), or the IP when there is no key. */
export const rateKey = (req: FastifyRequest) => bearer(req)?.slice(0, 12) ?? req.ip;

/** onRequest hook. `feature` is the plan limit the surface needs (the API or the MCP server). */
export const requireApiKey = (feature: "api" | "mcp") => async (req: FastifyRequest) => {
  const secret = bearer(req);
  if (!secret) throw bad();
  const db = getDb();
  const [row] = await db
    .select({ key: apiKeys, user: { id: users.id, role: users.role } })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.userId))
    .where(eq(apiKeys.keyHash, hashKey(secret)));
  const now = new Date();
  if (!row || row.key.revokedAt || (row.key.expiresAt && row.key.expiresAt <= now)) throw bad();
  // A company key runs on its company owner's plan (like the AI does); an OAuth token on its person's plan.
  const payer = row.key.tenantId ? await ownerOf(row.key.tenantId) : row.user;
  if (!payer) throw bad();
  const ent = await entitlementsOf(payer);
  // An OAuth token (no company) on a plan without MCP still reaches the profile wizard: a few tools and a small daily quota.
  const wizardOnly = feature === "mcp" && !row.key.tenantId && !ent.unlimited && !ent.limits.mcp;
  if (!ent.unlimited && !ent.limits[feature] && !wizardOnly) {
    throw planLimit(`Tu plan ${ent.planName} no incluye ${feature === "api" ? "la API" : "el servidor MCP"}. Cambia de plan para usarlo.`);
  }
  const [u] = await db
    .insert(apiUsage)
    .values({ keyId: row.key.id, day: now.toISOString().slice(0, 10), requests: 1 })
    .onConflictDoUpdate({ target: [apiUsage.keyId, apiUsage.day], set: { requests: sql`${apiUsage.requests} + 1` } })
    .returning({ requests: apiUsage.requests });
  const max = wizardOnly ? WIZARD_DAILY_REQUESTS : ent.limits.apiDailyRequests;
  if (max !== null && (u?.requests ?? 0) > max) throw new AppError(429, "quota_exceeded", `Llegaste al límite diario de ${max} solicitudes de tu plan ${ent.planName}. Vuelve mañana o cambia de plan.`);
  await db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, row.key.id));
  req.key = { id: row.key.id, userId: row.user.id, isAdmin: row.user.role === "platform_admin", tenantId: row.key.tenantId, scopes: row.key.scopes, name: row.key.name, ent, wizardOnly };
};
