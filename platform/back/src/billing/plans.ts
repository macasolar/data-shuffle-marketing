// Plans and what a user may do. Payments are not wired: the platform admin sets plans by hand (docs/PRODUCT-PLANS.md).
import { and, asc, count, eq, isNotNull, or } from "drizzle-orm";
import type { AuthUser } from "../auth/guards.js";
import { getDb } from "../db/client.js";
import { planLimit } from "../errors.js";
import { memberships, type PlanLimits, plans, subscriptions, tenants, users } from "../db/schema.js";

export type { PlanLimits };
export type Entitlements = { planId: string; planName: string; priceUsd: number; status: string; limits: PlanLimits; unlimited: boolean };

const GRACE_MS = 7 * 86_400_000;
const NO_LIMITS: PlanLimits = { maxCompanies: null, maxPeople: null, api: true, mcp: true, apiDailyRequests: null, ai: true, historyDays: null };

/**
 * What the user's plan allows. The platform admin is unlimited. Others get their subscription's plan when it is
 * active, trialing, or past_due within 7 days of the period end; otherwise the free plan. One query.
 */
export async function entitlementsOf(user: Pick<AuthUser, "id" | "role">): Promise<Entitlements> {
  if (user.role === "platform_admin") return { planId: "admin", planName: "Administración", priceUsd: 0, status: "active", limits: NO_LIMITS, unlimited: true };
  const rows = await getDb()
    .select({ id: plans.id, name: plans.name, priceUsd: plans.priceUsd, limits: plans.limits, status: subscriptions.status, periodEnd: subscriptions.currentPeriodEnd })
    .from(plans)
    .leftJoin(subscriptions, and(eq(subscriptions.planId, plans.id), eq(subscriptions.userId, user.id)))
    .where(or(eq(plans.id, "free"), isNotNull(subscriptions.userId)));
  const sub = rows.find((r) => r.status && (r.status === "active" || r.status === "trialing" || (r.status === "past_due" && r.periodEnd && r.periodEnd.getTime() > Date.now() - GRACE_MS)));
  const p = sub ?? rows.find((r) => r.id === "free") ?? rows[0];
  if (!p) throw new Error("plan 'free' is missing: run the migrations");
  return { planId: p.id, planName: p.name, priceUsd: p.priceUsd, status: sub?.status ?? "active", limits: p.limits, unlimited: false };
}

/** The AI of the platform is a paid feature: 402 plan_limit when the user's plan does not include it. */
export async function requireAi(user: Pick<AuthUser, "id" | "role">, tenantId?: string | null): Promise<void> {
  // The company's owner pays, so an editor on a paid owner's company may use the AI.
  const owner = tenantId ? await ownerOf(tenantId) : null;
  const e = await entitlementsOf(owner ?? user);
  if (e.unlimited || e.limits.ai) return;
  const whose = owner && owner.id !== user.id ? `El plan de esta empresa (${e.planName})` : `Tu plan ${e.planName}`;
  throw planLimit(`${whose} no incluye la IA de Data-Shuffle. Usa el botón Copiar prompt para tu IA, o cambia de plan.`);
}

/** The oldest owner of a company (id and role, enough for entitlementsOf), or null if it has none. */
export async function ownerOf(tenantId: string): Promise<Pick<AuthUser, "id" | "role"> | null> {
  const [o] = await getDb()
    .select({ id: users.id, role: users.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, "owner")))
    .orderBy(asc(memberships.createdAt))
    .limit(1);
  return o ?? null;
}

/** Companies the user owns (tenant not paused): what maxCompanies counts. */
export async function ownedCompanies(userId: string): Promise<number> {
  const [r] = await getDb()
    .select({ n: count() })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(and(eq(memberships.userId, userId), eq(memberships.role, "owner"), eq(tenants.paused, false)));
  return r?.n ?? 0;
}
