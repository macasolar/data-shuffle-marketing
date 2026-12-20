// Members (online presence users) and their companies. A company is a tenant; a member reaches it
// through dsm_memberships, and the JWT carries the one in scope, so the usual tenant checks apply.
import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { type AuthUser, isPlatformAdmin, PRESENCE_ROLES, requireRole } from "../auth/guards.js";
import { entitlementsOf, ownedCompanies, ownerOf } from "../billing/plans.js";
import { revokeCompanyKeys } from "../billing/api-keys.js";
import { hashPassword } from "../auth/password.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { checklistProgress, helpRequests, invites, type MembershipRole, memberships, subscriptions, tenants, users } from "../db/schema.js";
import { monthSpendUsd } from "../engine/pg-store.js";
import { AppError, conflictOnUnique, forbidden, notFound, planLimit } from "../errors.js";
import { idParams, publicUser, tenantById } from "./shared.js";
import { USER_CONFLICT } from "./tenants.routes.js";

/** Monthly AI spend a company created by a member starts with; the platform admin can change it in Clientes. */
export const NEW_COMPANY_LIMIT_USD = 5;
/** The portal's reserved task that stores the business profile (platform/front/src/checklist/profile.ts). */
const PROFILE_ITEM = "business-profile";

/** A member's companies with their role in each, oldest first. */
export async function companiesOf(userId: string) {
  return getDb()
    .select({ id: tenants.id, name: tenants.name, role: memberships.role })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(memberships.createdAt));
}

/** The session token for a user, scoped to one company (members) or to the user's own tenant. */
export const signFor = (app: FastifyInstance, u: Pick<AuthUser, "id" | "email" | "role">, tenantId: string | null) =>
  app.jwt.sign({ id: u.id, email: u.email, role: u.role, tenantId });

const INVITE_DAYS = 7;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const tokenParams = z.object({ token: z.string().min(10).max(100) });

/** The user's role in a company: the platform admin counts as owner; null = not part of it. */
export async function roleIn(a: AuthUser, tenantId: string): Promise<MembershipRole | null> {
  if (isPlatformAdmin(a)) return "owner";
  const [m] = await getDb()
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.userId, a.id), eq(memberships.tenantId, tenantId)));
  return m?.role ?? null;
}

/** Renaming, deleting and the team belong to owners (and the platform admin). */
async function assertOwner(a: AuthUser, tenantId: string) {
  if ((await roleIn(a, tenantId)) !== "owner") throw forbidden();
}

/** An invite by its raw token, with its company; valid = not accepted and not expired. */
async function inviteByToken(token: string) {
  const [i] = await getDb()
    .select({ id: invites.id, tenantId: invites.tenantId, role: invites.role, acceptedAt: invites.acceptedAt, expiresAt: invites.expiresAt, name: tenants.name })
    .from(invites)
    .innerJoin(tenants, eq(tenants.id, invites.tenantId))
    .where(eq(invites.tokenHash, sha256(token)));
  if (!i) throw notFound("Invitación");
  return { ...i, valid: !i.acceptedAt && i.expiresAt > new Date() };
}
/** 402 when the company's owner plan has no room for one more person (members, plus pending invites when asked). */
async function assertPeopleRoom(tenantId: string, withInvites: boolean) {
  const owner = await ownerOf(tenantId);
  if (!owner) return;
  const e = await entitlementsOf(owner);
  const max = e.limits.maxPeople;
  if (max === null) return;
  const db = getDb();
  const [m] = await db.select({ n: count() }).from(memberships).where(eq(memberships.tenantId, tenantId));
  let people = m?.n ?? 0;
  if (withInvites) {
    const [i] = await db.select({ n: count() }).from(invites).where(and(eq(invites.tenantId, tenantId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())));
    people += i?.n ?? 0;
  }
  if (people >= max) throw planLimit(`Tu plan ${e.planName} permite ${max} ${max === 1 ? "persona" : "personas"} por empresa. Cambia de plan para sumar más.`);
}
const gone = () => new AppError(410, "invite_expired", "La invitación venció o ya fue usada");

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

/** Creates a company owned by `user`, within the plan's company limit (the platform admin has none). Shared by the portal route and the MCP tool. */
export async function createCompany(user: Pick<AuthUser, "id" | "role">, name: string) {
  if (user.role !== "platform_admin") {
    const e = await entitlementsOf(user);
    const max = e.limits.maxCompanies;
    if (max !== null && (await ownedCompanies(user.id)) >= max) {
      throw planLimit(`Tu plan ${e.planName} permite ${max} ${max === 1 ? "empresa" : "empresas"}. Cambia de plan para crear más.`);
    }
  }
  const company = await getDb().transaction(async (tx) => {
    const [t] = await tx.insert(tenants).values({ slug: slugOf(name), name, monthlyLimitUsd: NEW_COMPANY_LIMIT_USD }).returning();
    await tx.insert(memberships).values({ userId: user.id, tenantId: t!.id, role: "owner" });
    return t!;
  });
  return { id: company.id, name: company.name };
}

export const companyRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  const member = { onRequest: requireRole("member") };
  const owners = { onRequest: requireRole("member", "platform_admin") };
  const nameBody = z.object({ name: z.string().trim().min(2).max(120) });
  const authLimit = { rateLimit: { max: Number(process.env.AUTH_RATE_LIMIT ?? 10), timeWindow: "1 minute" } };

  app.post("/companies", { ...owners, schema: { body: nameBody } }, async (req, reply) => {
    const company = await createCompany(req.auth, req.body.name);
    return reply.code(201).send({ company, token: signFor(app, req.auth, isPlatformAdmin(req.auth) ? null : company.id) });
  });

  // "Mi cuenta": every company with its task statuses and business profile, so the portal shows progress per company.
  // The platform admin sees every active company.
  app.get("/companies", owners, async (req) => {
    const db = getDb();
    const companies = isPlatformAdmin(req.auth)
      ? (await db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(eq(tenants.paused, false)).orderBy(asc(tenants.createdAt))).map((c) => ({ ...c, role: "owner" as const }))
      : await companiesOf(req.auth.id);
    if (!companies.length) return [];
    const ids = companies.map((c) => c.id);
    const rows = await db
      .select({ tenantId: checklistProgress.tenantId, itemId: checklistProgress.itemId, status: checklistProgress.status, values: checklistProgress.values })
      .from(checklistProgress)
      .where(inArray(checklistProgress.tenantId, ids));
    const helps = await db.select({ tenantId: helpRequests.tenantId, n: count() }).from(helpRequests).where(inArray(helpRequests.tenantId, ids)).groupBy(helpRequests.tenantId);
    return companies.map((c) => {
      const mine = rows.filter((r) => r.tenantId === c.id);
      return {
        ...c,
        progress: mine.map(({ itemId, status }) => ({ itemId, status })),
        profile: mine.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {},
        helpRequests: helps.find((h) => h.tenantId === c.id)?.n ?? 0,
      };
    });
  });

  app.get("/me/usage", { onRequest: requireRole(...PRESENCE_ROLES) }, async (req) => ({
    spentUsd: await monthSpendUsd(getDb(), req.auth.id, new Date()),
    limitUsd: req.auth.role === "member" ? config.MEMBER_MONTHLY_LIMIT_USD : null,
  }));

  app.patch("/companies/:id", { ...owners, schema: { params: idParams, body: nameBody } }, async (req) => {
    await assertOwner(req.auth, req.params.id);
    const [t] = await getDb().update(tenants).set({ name: req.body.name }).where(eq(tenants.id, req.params.id)).returning();
    if (!t) throw notFound("Empresa");
    return { id: t.id, name: t.name };
  });

  // Tenants are never dropped (costs and jobs point at them): the company is paused and loses its people.
  app.delete("/companies/:id", { ...owners, schema: { params: idParams } }, async (req, reply) => {
    await assertOwner(req.auth, req.params.id);
    const id = req.params.id;
    await getDb().transaction(async (tx) => {
      await tx.delete(memberships).where(eq(memberships.tenantId, id));
      await tx.delete(invites).where(and(eq(invites.tenantId, id), isNull(invites.acceptedAt)));
      await tx.update(tenants).set({ paused: true }).where(eq(tenants.id, id));
      await revokeCompanyKeys(tx, id);
    });
    return reply.code(204).send();
  });

  app.get("/companies/:id/team", { ...owners, schema: { params: idParams } }, async (req) => {
    const role = await roleIn(req.auth, req.params.id);
    if (!role) throw forbidden();
    const db = getDb();
    const members = await db
      .select({ userId: memberships.userId, email: users.email, role: memberships.role, createdAt: memberships.createdAt })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.tenantId, req.params.id))
      .orderBy(asc(memberships.createdAt));
    const pending =
      role === "owner"
        ? await db
            .select({ id: invites.id, role: invites.role, createdAt: invites.createdAt, expiresAt: invites.expiresAt })
            .from(invites)
            .where(and(eq(invites.tenantId, req.params.id), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
            .orderBy(desc(invites.createdAt))
        : [];
    return { members, invites: pending };
  });

  app.post(
    "/companies/:id/invites",
    { ...owners, schema: { params: idParams, body: z.object({ role: z.enum(["editor", "owner"]).default("editor") }) }, config: authLimit },
    async (req, reply) => {
      await assertOwner(req.auth, req.params.id);
      if (!isPlatformAdmin(req.auth)) await assertPeopleRoom(req.params.id, true);
      const token = randomBytes(24).toString("base64url");
      const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
      const [i] = await getDb()
        .insert(invites)
        .values({ tenantId: req.params.id, tokenHash: sha256(token), role: req.body.role, createdBy: req.auth.id, expiresAt })
        .returning({ id: invites.id });
      return reply.code(201).send({ id: i!.id, token, expiresAt });
    },
  );

  app.delete("/companies/:id/invites/:inviteId", { ...owners, schema: { params: idParams.extend({ inviteId: z.uuid() }) } }, async (req, reply) => {
    await assertOwner(req.auth, req.params.id);
    await getDb().delete(invites).where(and(eq(invites.id, req.params.inviteId), eq(invites.tenantId, req.params.id)));
    return reply.code(204).send();
  });

  app.delete("/companies/:id/members/:userId", { ...owners, schema: { params: idParams.extend({ userId: z.uuid() }) } }, async (req, reply) => {
    if (req.params.userId !== req.auth.id) await assertOwner(req.auth, req.params.id);
    const db = getDb();
    const ownersNow = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.tenantId, req.params.id), eq(memberships.role, "owner")));
    if (ownersNow.length <= 1 && ownersNow.some((o) => o.userId === req.params.userId)) {
      throw new AppError(409, "last_owner", "La empresa necesita al menos un propietario");
    }
    await db.transaction(async (tx) => {
      await tx.delete(memberships).where(and(eq(memberships.tenantId, req.params.id), eq(memberships.userId, req.params.userId)));
      await revokeCompanyKeys(tx, req.params.id, req.params.userId);
    });
    return reply.code(204).send();
  });

  // ---------- Invitations: the link /invitacion/<token> ----------
  // Marks the invite used only if nobody did first; a second simultaneous use rolls its transaction back.
  type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
  const claim = async (tx: Tx, inviteId: string, userId: string) => {
    const [ok] = await tx
      .update(invites)
      .set({ acceptedBy: userId, acceptedAt: new Date() })
      .where(and(eq(invites.id, inviteId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
      .returning({ id: invites.id });
    if (!ok) throw gone();
  };
  app.get("/invites/:token", { schema: { params: tokenParams } }, async (req) => {
    const i = await inviteByToken(req.params.token);
    return { company: { name: i.name }, role: i.role, valid: i.valid };
  });

  app.post("/invites/:token/accept", { ...member, schema: { params: tokenParams } }, async (req) => {
    const i = await inviteByToken(req.params.token);
    if (!i.valid) throw gone();
    await assertPeopleRoom(i.tenantId, false);
    await getDb().transaction(async (tx) => {
      await claim(tx, i.id, req.auth.id);
      await tx.insert(memberships).values({ userId: req.auth.id, tenantId: i.tenantId, role: i.role }).onConflictDoNothing();
    });
    return { company: { id: i.tenantId, name: i.name }, token: signFor(app, req.auth, i.tenantId) };
  });

  app.post(
    "/invites/:token/signup",
    {
      config: authLimit,
      schema: {
        params: tokenParams,
        body: z.object({ email: z.email(), password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200) }),
      },
    },
    async (req, reply) => {
      const i = await inviteByToken(req.params.token);
      if (!i.valid) throw gone();
      await assertPeopleRoom(i.tenantId, false);
      const passwordHash = await hashPassword(req.body.password);
      const u = await getDb()
        .transaction(async (tx) => {
          const [u] = await tx.insert(users).values({ tenantId: null, email: req.body.email.toLowerCase(), passwordHash, role: "member" }).returning();
          await claim(tx, i.id, u!.id);
          await tx.insert(memberships).values({ userId: u!.id, tenantId: i.tenantId, role: i.role });
          return u!;
        })
        .catch((e) => conflictOnUnique(e, USER_CONFLICT));
      return reply.code(201).send({ token: signFor(app, u, i.tenantId), company: { id: i.tenantId, name: i.name } });
    },
  );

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
    const subs = rows.length
      ? await db.select({ userId: subscriptions.userId, planId: subscriptions.planId }).from(subscriptions).where(inArray(subscriptions.userId, rows.map((u) => u.id)))
      : [];
    return rows.map((u) => ({
      ...publicUser(u),
      companies: links.filter((l) => l.userId === u.id).map(({ id, name }) => ({ id, name })),
      planId: subs.find((s) => s.userId === u.id)?.planId ?? "free",
    }));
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
      return reply.code(201).send({ ...publicUser(u!), companies: [], planId: "free" });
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
