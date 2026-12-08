// Who may do what. Every route that touches tenant data goes through tenantScope or assertTenant.
import type { FastifyRequest } from "fastify";
import type { Role } from "../db/schema.js";
import { AppError, forbidden } from "../errors.js";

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

export const ALL_ROLES: Role[] = ["platform_admin", "tenant_admin", "reviewer"];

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
  };
}

export const requireUser = () => requireRole(...ALL_ROLES);

export const isPlatformAdmin = (a: AuthUser) => a.role === "platform_admin";

/** A tenant's data: the platform admin, or any user of that tenant. */
export function assertTenant(a: AuthUser, tenantId: string) {
  if (!isPlatformAdmin(a) && a.tenantId !== tenantId) throw forbidden();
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
  if (requested && requested !== a.tenantId) throw forbidden();
  return a.tenantId!;
}
