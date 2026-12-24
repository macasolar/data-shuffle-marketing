import { eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { assertTenantAdmin, requireRole, requireUser } from "../auth/guards.js";
import { hashPassword } from "../auth/password.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { settings, tenants, tenantWorkflows, users } from "../db/schema.js";
import { AppError, conflictOnUnique, notFound } from "../errors.js";
import { listVersions } from "../workflows/loader.js";
import { idParams, publicUser, tenantById, tenantsWithConnections } from "./shared.js";

const settingsBody = z.record(z.string(), z.unknown());
const limit = z.number().nonnegative().nullable();
export const USER_CONFLICT = "No se pudo crear el usuario con ese correo. Use otro correo o consulte al administrador de la plataforma.";

export const tenantRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app, opts) => {
  const admin = { onRequest: requireRole("platform_admin") };

  app.get("/tenants", admin, async () => tenantsWithConnections(await getDb().select().from(tenants).orderBy(tenants.name)));

  app.post(
    "/tenants",
    {
      ...admin,
      schema: {
        body: z.object({
          slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, "solo minúsculas, números y guiones"),
          name: z.string().trim().min(2),
          monthlyLimitUsd: limit.optional(),
          settings: settingsBody.optional(),
        }),
      },
    },
    async (req, reply) => {
      const [t] = await getDb()
        .insert(tenants)
        .values({ slug: req.body.slug, name: req.body.name, monthlyLimitUsd: req.body.monthlyLimitUsd ?? null, settings: req.body.settings ?? {} })
        .returning()
        .catch((e) => conflictOnUnique(e, "Ya existe un cliente con ese slug"));
      return reply.code(201).send(await tenantById(t!.id));
    },
  );

  // Not in the spec table: the only way to set settings (Metricool brand, WhatsApp, site) and the limit.
  app.patch(
    "/tenants/:id",
    {
      ...admin,
      schema: {
        params: idParams,
        body: z.object({ name: z.string().trim().min(2).optional(), monthlyLimitUsd: limit.optional(), settings: settingsBody.optional() }),
      },
    },
    async (req) => {
      const [t] = await getDb().update(tenants).set(req.body).where(eq(tenants.id, req.params.id)).returning();
      if (!t) throw notFound("Cliente");
      return tenantById(t.id);
    },
  );

  app.get("/tenants/:id/users", { onRequest: requireUser(), schema: { params: idParams } }, async (req) => {
    assertTenantAdmin(req.auth, req.params.id);
    const rows = await getDb().select().from(users).where(eq(users.tenantId, req.params.id)).orderBy(users.email);
    return rows.map(publicUser);
  });

  app.post(
    "/tenants/:id/users",
    {
      onRequest: requireUser(),
      schema: {
        params: idParams,
        body: z.object({
          email: z.email(),
          password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200),
          role: z.enum(["tenant_admin", "reviewer"]),
        }),
      },
    },
    async (req, reply) => {
      assertTenantAdmin(req.auth, req.params.id);
      if (!(await tenantById(req.params.id))) throw notFound("Cliente");
      const [u] = await getDb()
        .insert(users)
        .values({ tenantId: req.params.id, email: req.body.email.toLowerCase(), passwordHash: await hashPassword(req.body.password), role: req.body.role })
        .returning()
        // Emails are unique across tenants: one generic answer, whichever tenant holds the address.
        .catch((e) => conflictOnUnique(e, USER_CONFLICT));
      return reply.code(201).send(publicUser(u!));
    },
  );

  app.put(
    "/tenants/:id/workflows/:wf",
    {
      onRequest: requireUser(),
      schema: {
        params: z.object({ id: z.uuid(), wf: z.string().regex(/^[a-z][a-z0-9-]*$/) }),
        body: z.object({ activeVersion: z.number().int().positive().nullable(), enabled: z.boolean() }),
      },
    },
    async (req) => {
      assertTenantAdmin(req.auth, req.params.id);
      const wf = listVersions(config.WORKFLOWS_DIR).find((w) => w.id === req.params.wf);
      if (!wf) throw notFound("Flujo");
      if (req.body.activeVersion != null && !wf.versions.includes(req.body.activeVersion)) throw new AppError(400, "bad_request", "Esa versión no existe");
      const values = { tenantId: req.params.id, workflowId: req.params.wf, ...req.body };
      await getDb()
        .insert(tenantWorkflows)
        .values(values)
        .onConflictDoUpdate({ target: [tenantWorkflows.tenantId, tenantWorkflows.workflowId], set: req.body });
      return values;
    },
  );

  const redirectUri = () => `${config.PUBLIC_URL ?? ""}/api/connections/metricool/callback`;

  app.post(
    "/tenants/:id/connections/metricool",
    { onRequest: requireUser(), schema: { params: idParams, body: z.object({ scope: z.enum(["read", "write"]).default("read") }).optional() } },
    async (req) => {
      assertTenantAdmin(req.auth, req.params.id);
      if (!config.PUBLIC_URL) throw new AppError(500, "config", "PUBLIC_URL is not set");
      return opts.oauth.start(req.params.id, req.body?.scope ?? "read", redirectUri());
    },
  );

  // Metricool sends the browser here; the connector checks the state it issued.
  app.get(
    "/connections/metricool/callback",
    { schema: { querystring: z.object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(500) }) } },
    async (req, reply) => {
      await opts.oauth.finish(req.query, redirectUri());
      return reply.redirect(`${config.PUBLIC_URL ?? ""}/connections?metricool=ok`);
    },
  );

  // Kill switch: one tenant, or every queue.
  app.post(
    "/admin/pause",
    { ...admin, schema: { body: z.object({ tenantId: z.uuid().optional(), paused: z.boolean() }) } },
    async (req) => {
      const db = getDb();
      if (req.body.tenantId) {
        const [t] = await db.update(tenants).set({ paused: req.body.paused }).where(eq(tenants.id, req.body.tenantId)).returning();
        if (!t) throw notFound("Cliente");
      } else {
        await db
          .insert(settings)
          .values({ key: "paused", value: req.body.paused })
          .onConflictDoUpdate({ target: settings.key, set: { value: req.body.paused } });
      }
      return req.body;
    },
  );
};

