// Who may do what. Every route that touches tenant data goes through tenantScope or assertTenant.
import { and, eq } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { getDb } from "../db/client.js";
import { memberships, type Role } from "../db/schema.js";
import { AppError, forbidden } from "../errors.js";

/** tenantId is the company in scope: a tenant user's own, or the one a member switched to (null = none yet). */
export type AuthUser = { id: string; email: string; role: Role; tenantId: string | null };

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthUser;
  }
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: AuthUser;
    user: AuthUser;
  }
}

/** Everyone with the marketing area. A member is left out: it only reaches the online presence routes. */
export const ALL_ROLES: Role[] = ["platform_admin", "tenant_admin", "reviewer"];
/** The online presence routes (checklist, its AI drafts, companies). */
export const PRESENCE_ROLES: Role[] = [...ALL_ROLES, "member"];

export const isMember = (a: AuthUser) => a.role === "member";

/**
 * onRequest hook: a valid JWT and one of the roles. The token carries id, role and tenant
 * (signed, 12 h), so a role change takes effect at the next login.
 */
export function requireRole(...roles: Role[]) {
  return async (req: FastifyRequest) => {
    try {
      await req.jwtVerify();
    } catch {
      throw new AppError(401, "unauthorized", "Sesión inválida o expirada");
    }
    const { id, email, role, tenantId } = req.user;
    req.auth = { id, email, role, tenantId };
    if (!roles.includes(role)) throw forbidden();
    // A member removed from a company (or whose company was deleted) loses it now, not when the 12 h token expires.
    if (role === "member" && tenantId) {
      const [m] = await getDb()
        .select({ tenantId: memberships.tenantId })
        .from(memberships)
        .where(and(eq(memberships.userId, id), eq(memberships.tenantId, tenantId)));
      if (!m) req.auth.tenantId = null;
    }
  };
}

export const requireUser = () => requireRole(...ALL_ROLES);

export const isPlatformAdmin = (a: AuthUser) => a.role === "platform_admin";

/** A tenant's data: the platform admin, or any user of that tenant. */
export function assertTenant(a: AuthUser, tenantId: string) {
  if (!isPlatformAdmin(a) && (!a.tenantId || a.tenantId !== tenantId)) throw forbidden();
}

/** Administering a tenant: the platform admin, or a tenant_admin of that tenant. */
export function assertTenantAdmin(a: AuthUser, tenantId: string) {
  if (isPlatformAdmin(a)) return;
  if (a.role !== "tenant_admin" || a.tenantId !== tenantId) throw forbidden();
}

/**
 * The tenant a list query is limited to. A tenant user always gets their own tenant (asking for
 * another is refused). A platform admin gets the one asked for, or null meaning all tenants.
 */
export function tenantScope(a: AuthUser, requested?: string): string | null {
  if (isPlatformAdmin(a)) return requested ?? null;
  // A member with no company yet must not fall through to "all tenants".
  if (!a.tenantId) throw forbidden();
  if (requested && requested !== a.tenantId) throw forbidden();
  return a.tenantId!;
}
