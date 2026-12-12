// Guards and error shapes, through the real app with no database: every case is refused before a query,
// except the member guard's own membership lookup, answered here as "still a member".
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { assertTenant, assertTenantAdmin, tenantScope, type AuthUser } from "../src/auth/guards.js";
import { hashPassword, verifyPassword } from "../src/auth/password.js";
import { loadConfig } from "../src/config.js";
import { makeDeps, TENANT_A, TENANT_B } from "./fakes.js";

vi.mock("../src/db/client.js", () => {
  const chain = { select: () => chain, from: () => chain, where: async () => [{ tenantId: "member-of-it" }] };
  return { getDb: () => chain };
});

const admin: AuthUser = { id: "u0", email: "a@x", role: "platform_admin", tenantId: null };
const tadmin: AuthUser = { id: "u1", email: "t@x", role: "tenant_admin", tenantId: TENANT_A };
const reviewer: AuthUser = { id: "u2", email: "r@x", role: "reviewer", tenantId: TENANT_A };
const member: AuthUser = { id: "u3", email: "m@x", role: "member", tenantId: TENANT_A };
const newMember: AuthUser = { id: "u4", email: "n@x", role: "member", tenantId: null };

let app: FastifyInstance;
const tokens: Record<string, string> = {};

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
  for (const u of [admin, tadmin, reviewer, member]) tokens[u.role] = app.jwt.sign(u);
  tokens.newMember = app.jwt.sign(newMember);
});
afterAll(() => app.close());

const call = (method: "GET" | "POST" | "PUT", url: string, role?: string, payload?: unknown) =>
  app.inject({ method, url, payload: payload as object, headers: role ? { authorization: `Bearer ${tokens[role]}` } : {} });

describe("guards", () => {
  test("tenant scope: a tenant user only ever sees their tenant; the platform admin chooses", () => {
    expect(tenantScope(reviewer)).toBe(TENANT_A);
    expect(tenantScope(reviewer, TENANT_A)).toBe(TENANT_A);
    expect(() => tenantScope(reviewer, TENANT_B)).toThrow();
    expect(tenantScope(admin)).toBeNull();
    expect(tenantScope(admin, TENANT_B)).toBe(TENANT_B);
  });

  test("a member without a company is in no tenant at all, never in all of them", () => {
    expect(() => tenantScope(newMember)).toThrow();
    expect(() => assertTenant(newMember, TENANT_A)).toThrow();
    expect(tenantScope(member)).toBe(TENANT_A);
    expect(() => tenantScope(member, TENANT_B)).toThrow();
  });

  test("tenant admin rights stay inside the tenant; reviewers have none", () => {
    expect(() => assertTenantAdmin(tadmin, TENANT_A)).not.toThrow();
    expect(() => assertTenantAdmin(tadmin, TENANT_B)).toThrow();
    expect(() => assertTenantAdmin(reviewer, TENANT_A)).toThrow();
    expect(() => assertTenantAdmin(admin, TENANT_B)).not.toThrow();
    expect(() => assertTenant(reviewer, TENANT_B)).toThrow();
  });

  test("scrypt hashes verify and reject", async () => {
    const h = await hashPassword("correcto-caballo");
    expect(await verifyPassword("correcto-caballo", h)).toBe(true);
    expect(await verifyPassword("otra", h)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
    expect(h).toMatch(/^scrypt:32768:8:1:[0-9a-f]{32}:[0-9a-f]{128}$/);
    // A hash stored before the parameters were (salt:hash, Node's defaults) still verifies.
    const { scryptSync } = await import("node:crypto");
    const salt = Buffer.alloc(16, 7);
    const legacy = `${salt.toString("hex")}:${scryptSync("vieja-clave", salt, 64).toString("hex")}`;
    expect(await verifyPassword("vieja-clave", legacy)).toBe(true);
    expect(await verifyPassword("otra", legacy)).toBe(false);
  });

  test("JWT_SECRET shorter than 32 bytes is refused at startup", () => {
    expect(() => loadConfig({ JWT_SECRET: "corto" })).toThrow(/32 bytes/);
    expect(loadConfig({ JWT_SECRET: "x".repeat(32) }).JWT_SECRET).toHaveLength(32);
  });
});

describe("routes", () => {
  test("a member reaches only the online presence: no marketing route, no other workflow, no admin", async () => {
    for (const url of ["/api/costs", "/api/leads", "/api/workflows", "/api/results", "/api/kb/proposals", "/api/tenants", `/api/tenants/${TENANT_A}/users`, "/api/admin/members", "/api/live"]) {
      expect((await call("GET", url, "member")).statusCode, url).toBe(403);
    }
    expect((await call("POST", "/api/jobs", "member", { tenantId: TENANT_A, workflowId: "social-post", input: {} })).statusCode).toBe(403);
    expect((await call("POST", "/api/jobs", "member", { tenantId: TENANT_B, workflowId: "presence-fields", input: {} })).statusCode).toBe(403);
    expect((await call("POST", "/api/admin/members", "member", { email: "x@y.com", password: "una-clave-larga" })).statusCode).toBe(403);
    // Not before it has a company, and other roles cannot create companies.
    expect((await call("GET", "/api/jobs", "newMember")).statusCode).toBe(403);
    expect((await call("GET", `/api/checklist?tenantId=${TENANT_A}`, "newMember")).statusCode).toBe(403);
    expect((await call("POST", "/api/companies", "reviewer", { name: "Otra" })).statusCode).toBe(403);
  });

  test("no token or a bad token is 401 with the error shape", async () => {
    const r = await call("GET", "/api/jobs");
    expect(r.statusCode).toBe(401);
    expect(r.json()).toEqual({ error: { code: "unauthorized", message: expect.any(String) } });
    const forged = await app.inject({ method: "GET", url: "/api/me", headers: { authorization: "Bearer abc.def.ghi" } });
    expect(forged.statusCode).toBe(401);
  });

  test("tenant users cannot read or write another tenant", async () => {
    for (const url of [`/api/jobs?tenantId=${TENANT_B}`, `/api/costs?tenantId=${TENANT_B}`, `/api/leads?tenantId=${TENANT_B}`, `/api/checklist?tenantId=${TENANT_B}`, `/api/results?tenantId=${TENANT_B}`, `/api/kb/proposals?tenantId=${TENANT_B}`, `/api/workflows?tenantId=${TENANT_B}`]) {
      const r = await call("GET", url, "reviewer");
      expect(r.statusCode, url).toBe(403);
      expect(r.json().error.code).toBe("forbidden");
    }
    expect((await call("POST", "/api/jobs", "tenant_admin", { tenantId: TENANT_B, workflowId: "social", input: {} })).statusCode).toBe(403);
    expect((await call("POST", "/api/leads", "reviewer", { tenantId: TENANT_B, channel: "whatsapp", contact: "x" })).statusCode).toBe(403);
    expect((await call("PUT", "/api/checklist/context", "tenant_admin", { tenantId: TENANT_B, context: "x" })).statusCode).toBe(403);
    expect((await call("PUT", "/api/checklist/dominio-propio", "reviewer", { tenantId: TENANT_B, status: "done" })).statusCode).toBe(403);
    expect((await call("GET", `/api/tenants/${TENANT_B}/users`, "tenant_admin")).statusCode).toBe(403);
    expect((await call("PUT", `/api/tenants/${TENANT_A}/workflows/social`, "reviewer", { activeVersion: 1, enabled: true })).statusCode).toBe(403);
  });

  test("platform-admin routes refuse tenant users", async () => {
    expect((await call("GET", "/api/tenants", "tenant_admin")).statusCode).toBe(403);
    expect((await call("GET", "/api/live", "tenant_admin")).statusCode).toBe(403);
    expect((await call("POST", "/api/admin/pause", "reviewer", { paused: true })).statusCode).toBe(403);
  });

  test("bodies are validated with the error shape; unknown routes are 404", async () => {
    const r = await call("POST", "/api/auth/login", undefined, { email: "no-es-correo", password: "x" });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe("validation");
    expect((await call("GET", "/api/nada", "reviewer")).json()).toEqual({ error: { code: "not_found", message: "Ruta no encontrada" } });
  });
});
