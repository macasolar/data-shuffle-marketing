// Per-tenant progress on the online-presence checklist. The items are portal content; the API only
// stores what each tenant has done, so adding or rewording items needs no migration.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, asc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { assertTenant, PRESENCE_ROLES, requireRole } from "../auth/guards.js";
import { getDb } from "../db/client.js";
import { config } from "../config.js";
import { presenceChecks } from "../connectors/audit/checks.js";
import { parseTargetUrl, UnsafeUrlError } from "../connectors/safe-fetch.js";
import { CHECKLIST_STATUSES, checklistFiles, checklistProgress, helpRequests, tenants, users } from "../db/schema.js";
import { AppError, notFound } from "../errors.js";
import { safeObjectName } from "../media/gcs.js";

const tenantQuery = z.object({ tenantId: z.uuid() });
// The business context lives in tenant settings, so every workflow prompt gets it in {{tenant}}.
export const CONTEXT_KEY = "businessContext";
export const MAX_CONTEXT = 30_000;
// A task's saved data: field id -> text. Sent whole each time, so it replaces the task's previous values.
const values = z
  .record(z.string().regex(/^[a-z0-9-]{1,60}$/), z.string().max(4000))
  .refine((v) => Object.keys(v).length <= 80, "Demasiados campos");

const itemId = z.string().regex(/^[a-z0-9-]{1,80}$/);
const fieldId = z.string().regex(/^[a-z0-9-]{1,60}$/);
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
// Brand files, photos, short videos and documents. Anything else is refused.
const FILE_TYPE = /^(image\/(png|jpeg|gif|webp|svg\+xml|avif|x-icon|vnd\.microsoft\.icon)|video\/(mp4|quicktime|webm)|application\/(pdf|postscript|illustrator))$/;

const fileColumns = {
  id: checklistFiles.id,
  itemId: checklistFiles.itemId,
  fieldId: checklistFiles.fieldId,
  name: checklistFiles.name,
  mime: checklistFiles.mime,
  size: checklistFiles.size,
  createdAt: checklistFiles.createdAt,
};

export const checklistRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app, opts) => {
  app.addHook("onRequest", requireRole(...PRESENCE_ROLES));
  // Uploads are the raw file bytes with the file's own type; scoped to this plugin.
  app.addContentTypeParser(/^(image|video|application\/(pdf|postscript|illustrator))/, { parseAs: "buffer", bodyLimit: MAX_FILE_BYTES }, (_req, body, done) => done(null, body));

  const select = () =>
    getDb()
      .select({
        itemId: checklistProgress.itemId,
        status: checklistProgress.status,
        note: checklistProgress.note,
        values: checklistProgress.values,
        updatedAt: checklistProgress.updatedAt,
        updatedBy: users.email,
      })
      .from(checklistProgress)
      .leftJoin(users, eq(users.id, checklistProgress.updatedBy));

  app.get("/checklist", { schema: { querystring: tenantQuery } }, async (req) => {
    assertTenant(req.auth, req.query.tenantId);
    const [t] = await getDb().select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, req.query.tenantId));
    if (!t) throw notFound("Cliente");
    const context = t.settings[CONTEXT_KEY];
    const progress = await select().where(eq(checklistProgress.tenantId, req.query.tenantId));
    const files = await getDb().select(fileColumns).from(checklistFiles).where(eq(checklistFiles.tenantId, req.query.tenantId)).orderBy(asc(checklistFiles.createdAt));
    return { context: typeof context === "string" ? context : "", progress, files };
  });

  app.put(
    "/checklist/context",
    { schema: { body: z.object({ tenantId: z.uuid(), context: z.string().max(MAX_CONTEXT) }) } },
    async (req) => {
      assertTenant(req.auth, req.body.tenantId);
      const context = req.body.context.trim();
      // Merged into settings so the other keys (Metricool, site, WhatsApp) stay as they are.
      const [t] = await getDb()
        .update(tenants)
        .set({ settings: sql`${tenants.settings} || ${JSON.stringify({ [CONTEXT_KEY]: context })}::jsonb` })
        .where(eq(tenants.id, req.body.tenantId))
        .returning({ id: tenants.id });
      if (!t) throw notFound("Cliente");
      return { context };
    },
  );

  app.put(
    "/checklist/:itemId",
    {
      schema: {
        params: z.object({ itemId }),
        body: z.object({
          tenantId: z.uuid(),
          status: z.enum(CHECKLIST_STATUSES).optional(),
          note: z.string().max(4000).nullable().optional(),
          values: values.optional(),
        }),
      },
    },
    async (req) => {
      const { tenantId, status, note } = req.body;
      assertTenant(req.auth, tenantId);
      // Anything undefined keeps its current value; a null or "" note clears it; empty values are dropped.
      const kept = req.body.values && Object.fromEntries(Object.entries(req.body.values).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
      const set = {
        updatedBy: req.auth.id,
        updatedAt: new Date(),
        ...(status && { status }),
        ...(note !== undefined && { note: note?.trim() || null }),
        ...(kept && { values: kept }),
      };
      const [row] = await getDb()
        .insert(checklistProgress)
        .values({ tenantId, itemId: req.params.itemId, ...set })
        .onConflictDoUpdate({ target: [checklistProgress.tenantId, checklistProgress.itemId], set })
        .returning({
          itemId: checklistProgress.itemId,
          status: checklistProgress.status,
          note: checklistProgress.note,
          values: checklistProgress.values,
          updatedAt: checklistProgress.updatedAt,
        });
      return { ...row!, updatedBy: req.auth.email };
    },
  );

  app.post(
    "/checklist/:itemId/files/:fieldId",
    { schema: { params: z.object({ itemId, fieldId }), querystring: z.object({ tenantId: z.uuid(), name: z.string().min(1).max(200) }) } },
    async (req, reply) => {
      const { tenantId, name } = req.query;
      assertTenant(req.auth, tenantId);
      const mime = (req.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      if (!FILE_TYPE.test(mime)) throw new AppError(415, "bad_request", "Tipo de archivo no permitido");
      const body = req.body as Buffer;
      if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError(400, "bad_request", "Archivo vacío");
      // <tenant>/<item>/<field>/<file id>-<safe name>: every part is validated, so the path stays inside UPLOADS_DIR.
      const id = randomUUID();
      const path = [tenantId, req.params.itemId, req.params.fieldId, `${id}-${safeObjectName(name)}`].join("/");
      const abs = join(config.UPLOADS_DIR, path);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, body, { flag: "wx" });
      try {
        const [row] = await getDb()
          .insert(checklistFiles)
          .values({ id, tenantId, itemId: req.params.itemId, fieldId: req.params.fieldId, name, path, mime, size: body.length, uploadedBy: req.auth.id })
          .returning(fileColumns);
        return reply.code(201).send(row);
      } catch (e) {
        await rm(abs, { force: true }); // no row, no orphan file
        throw e;
      }
    },
  );

  const fileRow = async (id: string, auth: Parameters<typeof assertTenant>[0]) => {
    const [row] = await getDb().select().from(checklistFiles).where(eq(checklistFiles.id, id));
    if (!row) throw notFound("Archivo");
    assertTenant(auth, row.tenantId);
    return row;
  };

  app.get("/checklist/files/:id", { schema: { params: z.object({ id: z.uuid() }), querystring: z.object({ download: z.literal("1").optional() }) } }, async (req, reply) => {
    const row = await fileRow(req.params.id, req.auth);
    const bytes = await readFile(join(config.UPLOADS_DIR, row.path)).catch(() => {
      throw notFound("Archivo");
    });
    const disposition = req.query.download ? "attachment" : "inline";
    return reply
      .type(row.mime)
      .header("content-disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(row.name)}`)
      .header("x-content-type-options", "nosniff")
      // An uploaded SVG or PDF opened directly must not run scripts on this origin.
      .header("content-security-policy", "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'")
      .header("cache-control", "private, max-age=3600")
      .send(bytes);
  });

  app.delete("/checklist/files/:id", { schema: { params: z.object({ id: z.uuid() }) } }, async (req, reply) => {
    const row = await fileRow(req.params.id, req.auth);
    await getDb().delete(checklistFiles).where(and(eq(checklistFiles.id, row.id), eq(checklistFiles.tenantId, row.tenantId)));
    await rm(join(config.UPLOADS_DIR, row.path), { force: true });
    return reply.code(204).send();
  });

  // Quick public check of the company's website (no PageSpeed): which guide tasks it can already confirm.
  // Every fetch goes through safe-fetch; the answer is the portal's to store with the business profile.
  app.post(
    "/checklist/scan",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: { body: z.object({ tenantId: z.uuid(), url: z.string().trim().min(4).max(300) }) },
    },
    async (req) => {
      assertTenant(req.auth, req.body.tenantId);
      let site: string;
      try {
        site = parseTargetUrl(/^https?:\/\//i.test(req.body.url) ? req.body.url : `https://${req.body.url}`).toString();
      } catch (e) {
        throw new AppError(400, "bad_request", e instanceof UnsafeUrlError ? `Sitio no permitido: ${e.message}` : "La dirección del sitio no es válida");
      }
      const data = await opts.deps().audit.collect({ tenantId: req.body.tenantId, target: { site }, quick: true });
      return { url: site, checkedAt: new Date().toISOString(), ...presenceChecks(data) };
    },
  );

  app.post(
    "/checklist/help",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 hour" } },
      schema: { body: z.object({ tenantId: z.uuid(), itemId, note: z.string().trim().max(1000).optional() }) },
    },
    async (req, reply) => {
      assertTenant(req.auth, req.body.tenantId);
      await getDb()
        .insert(helpRequests)
        .values({ tenantId: req.body.tenantId, itemId: req.body.itemId, note: req.body.note || null, requestedBy: req.auth.id });
      return reply.code(204).send();
    },
  );
};
