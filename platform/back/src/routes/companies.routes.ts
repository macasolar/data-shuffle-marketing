// Members (online presence users) and their companies. A company is a tenant; a member reaches it
// through dsm_memberships, and the JWT carries the one in scope, so the usual tenant checks apply.
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { type AuthUser, requireRole } from "../auth/guards.js";
import { hashPassword } from "../auth/password.js";
import { getDb } from "../db/client.js";
import { checklistProgress, helpRequests, memberships, tenants, users } from "../db/schema.js";
import { conflictOnUnique, forbidden } from "../errors.js";
import { idParams, publicUser, tenantById } from "./shared.js";
import { USER_CONFLICT } from "./tenants.routes.js";

/** Monthly AI spend a company created by a member starts with; the platform admin can change it in Clientes. */
export const NEW_COMPANY_LIMIT_USD = 5;
/** The portal's reserved task that stores the business profile (platform/front/src/checklist/profile.ts). */
const PROFILE_ITEM = "perfil-negocio";

/** A member's companies, oldest first. */
export async function companiesOf(userId: string) {
  return getDb()
    .select({ id: tenants.id, name: tenants.name })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(memberships.createdAt));
}

/** The session token for a user, scoped to one company (members) or to the user's own tenant. */
export const signFor = (app: FastifyInstance, u: Pick<AuthUser, "id" | "email" | "role">, tenantId: string | null) =>
  app.jwt.sign({ id: u.id, email: u.email, role: u.role, tenantId });

const slugOf = (name: string) =>
  `${
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30) || "empresa"
  }-${randomBytes(3).toString("hex")}`;

export const companyRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  const member = { onRequest: requireRole("member") };

  app.post("/companies", { ...member, schema: { body: z.object({ name: z.string().trim().min(2).max(120) }) } }, async (req, reply) => {
    const company = await getDb().transaction(async (tx) => {
      const [t] = await tx.insert(tenants).values({ slug: slugOf(req.body.name), name: req.body.name, monthlyLimitUsd: NEW_COMPANY_LIMIT_USD }).returning();
      await tx.insert(memberships).values({ userId: req.auth.id, tenantId: t!.id });
      return t!;
    });
    return reply.code(201).send({ company: { id: company.id, name: company.name }, token: signFor(app, req.auth, company.id) });
  });

  // "Mi cuenta": every company with its task statuses and business profile, so the portal shows progress per company.
  app.get("/companies", member, async (req) => {
    const companies = await companiesOf(req.auth.id);
    if (!companies.length) return [];
    const rows = await getDb()
      .select({ tenantId: checklistProgress.tenantId, itemId: checklistProgress.itemId, status: checklistProgress.status, values: checklistProgress.values })
      .from(checklistProgress)
      .where(
        inArray(
          checklistProgress.tenantId,
          companies.map((c) => c.id),
        ),
      );
    return companies.map((c) => {
      const mine = rows.filter((r) => r.tenantId === c.id);
      return {
        ...c,
        progress: mine.map(({ itemId, status }) => ({ itemId, status })),
        profile: mine.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {},
      };
    });
  });

  app.post("/companies/:id/switch", { ...member, schema: { params: idParams } }, async (req) => {
    const [m] = await getDb()
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, req.auth.id), eq(memberships.tenantId, req.params.id)));
    if (!m) throw forbidden();
    return { token: signFor(app, req.auth, req.params.id), tenant: await tenantById(req.params.id) };
  });

  // ---------- Platform admin: members ----------
  const admin = { onRequest: requireRole("platform_admin") };

  app.get("/admin/members", admin, async () => {
    const db = getDb();
    const rows = await db.select().from(users).where(eq(users.role, "member")).orderBy(asc(users.email));
    const links = rows.length
      ? await db
          .select({ userId: memberships.userId, id: tenants.id, name: tenants.name })
          .from(memberships)
          .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
          .where(
            inArray(
              memberships.userId,
              rows.map((u) => u.id),
            ),
          )
      : [];
    return rows.map((u) => ({ ...publicUser(u), companies: links.filter((l) => l.userId === u.id).map(({ id, name }) => ({ id, name })) }));
  });

  app.post(
    "/admin/members",
    {
      ...admin,
      schema: {
        body: z.object({ email: z.email(), password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200) }),
      },
    },
    async (req, reply) => {
      const [u] = await getDb()
        .insert(users)
        .values({ tenantId: null, email: req.body.email.toLowerCase(), passwordHash: await hashPassword(req.body.password), role: "member" })
        .returning()
        .catch((e) => conflictOnUnique(e, USER_CONFLICT));
      return reply.code(201).send({ ...publicUser(u!), companies: [] });
    },
  );

  app.get("/admin/help-requests", admin, async () =>
    getDb()
      .select({ id: helpRequests.id, itemId: helpRequests.itemId, note: helpRequests.note, createdAt: helpRequests.createdAt, company: tenants.name, email: users.email })
      .from(helpRequests)
      .innerJoin(tenants, eq(tenants.id, helpRequests.tenantId))
      .leftJoin(users, eq(users.id, helpRequests.requestedBy))
      .orderBy(desc(helpRequests.createdAt))
      .limit(200),
  );
};
