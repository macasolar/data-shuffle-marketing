// Per-tenant progress on the online-presence checklist. The items are portal content; the API only
// stores what each tenant has done, so adding or rewording items needs no migration.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { assertTenant, PRESENCE_ROLES, requireRole } from "../auth/guards.js";
import { loadCatalogue } from "../api/catalogue.js";
import { assertDomainRate, checkDomain } from "../api/domain-check.js";
import { announceVersion, AUTO_NAME, autoVersion, createVersion, diffTask, record, userActor, writeContext, type VersionRef } from "../api/history.js";
import { emit } from "../webhooks/webhooks.js";
import { requireAi } from "../billing/plans.js";
import { getDb } from "../db/client.js";
import { config } from "../config.js";
import { presenceChecks } from "../connectors/audit/checks.js";
import type { SiteFindings } from "../connectors/audit/crawl.js";
import { parseTargetUrl, UnsafeUrlError } from "../connectors/safe-fetch.js";
import { CHECKLIST_STATUSES, checklistFiles, checklistProgress, helpRequests, sitePages, tenants, users } from "../db/schema.js";
import { AppError, notFound } from "../errors.js";
import { createJob } from "../engine/engine.js";
import { allowedMime, assertSafeSvg, fileColumns, MAX_FILE_BYTES, removeChecklistFile, saveChecklistFile } from "../media/checklist-files.js";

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
export { MAX_FILE_BYTES };
const allowed = allowedMime;

const SOURCE_CAP = 40_000;
/** The text of the website and of the uploaded documents, which never leaves the server, for the plan workflow. */
export async function planSources(tenantId: string) {
  const db = getDb();
  const pages = await db.select().from(sitePages).where(eq(sitePages.tenantId, tenantId)).orderBy(asc(sitePages.url));
  const docs = await db
    .select({ name: checklistFiles.name, text: checklistFiles.text })
    .from(checklistFiles)
    .where(and(eq(checklistFiles.tenantId, tenantId), isNull(checklistFiles.deletedAt), sql`char_length(${checklistFiles.text}) > 0`))
    .orderBy(asc(checklistFiles.createdAt));
  const sitio = pages.map((p) => [`## ${p.title || p.kind} (${p.url})`, p.description, ...p.headings.map((h) => `- ${h}`), p.text].filter(Boolean).join("\n"));
  const documentos = docs.map((d) => `## ${d.name}\n${d.text}`);
  return { sitio: sitio.join("\n\n").slice(0, SOURCE_CAP), documentos: documentos.join("\n\n").slice(0, SOURCE_CAP) };
}

export const checklistRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app, opts) => {
  app.addHook("onRequest", requireRole(...PRESENCE_ROLES));
  // Uploads are the raw file bytes with the file's own type; scoped to this plugin.
  // text/plain has a built-in string parser; in this plugin it is a file like any other.
  app.removeContentTypeParser("text/plain");
  app.addContentTypeParser(/^(image|video|text\/(plain|markdown|csv)|application\/(pdf|postscript|illustrator|vnd\.))/, { parseAs: "buffer", bodyLimit: MAX_FILE_BYTES }, (_req, body, done) =>
    done(null, body),
  );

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

  // Looks a domain up in the public registry; 30 a minute per person.
  app.get("/checklist/domain-check", { schema: { querystring: z.object({ name: z.string().max(253) }) } }, async (req) => {
    assertDomainRate(req.auth.id);
    return checkDomain(req.query.name);
  });

  app.get("/checklist", { schema: { querystring: tenantQuery } }, async (req) => {
    assertTenant(req.auth, req.query.tenantId);
    const [t] = await getDb().select({ settings: tenants.settings, publicId: tenants.publicId }).from(tenants).where(eq(tenants.id, req.query.tenantId));
    if (!t) throw notFound("Cliente");
    const context = t.settings[CONTEXT_KEY];
    const progress = await select().where(eq(checklistProgress.tenantId, req.query.tenantId));
    const files = await getDb().select(fileColumns).from(checklistFiles).where(and(eq(checklistFiles.tenantId, req.query.tenantId), isNull(checklistFiles.deletedAt))).orderBy(asc(checklistFiles.createdAt));
    // publicBase + /<item>/<field>/<name> (or /<item>/<field>/<fileId>/<name>) is the public link of a file in a public target.
    return { context: typeof context === "string" ? context : "", progress, files, publicBase: `${(config.PUBLIC_URL ?? "").replace(/\/+$/, "")}/f/${t.publicId}` };
  });

  app.put(
    "/checklist/context",
    { schema: { body: z.object({ tenantId: z.uuid(), context: z.string().max(MAX_CONTEXT) }) } },
    async (req) => {
      assertTenant(req.auth, req.body.tenantId);
      const context = req.body.context.trim();
      await getDb().transaction((tx) => writeContext(tx, req.body.tenantId, context, userActor(req.auth)));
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
          // The portal says the values come from the AI: more than one changed field first saves a version.
          ai: z.boolean().optional(),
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
      let saved: VersionRef | undefined;
      const row = await getDb().transaction(async (tx) => {
        const [old] = await tx.select().from(checklistProgress).where(and(eq(checklistProgress.tenantId, tenantId), eq(checklistProgress.itemId, req.params.itemId))).for("update");
        const cur = { status: old?.status ?? "pending", note: old?.note ?? null, values: old?.values ?? {} };
        const log = diffTask(req.params.itemId, cur, { status: status ?? cur.status, note: note !== undefined ? note?.trim() || null : cur.note, values: kept ?? cur.values });
        if (req.body.ai && log.filter((l) => l.kind === "value").length > 1) saved = await createVersion(tx, tenantId, "before_ai_apply", AUTO_NAME.before_ai_apply, req.auth.id);
        const [r] = await tx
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
        await record(tx, tenantId, req.params.itemId, userActor(req.auth), log);
        return r;
      });
      if (saved) await announceVersion(tenantId, saved);
      const task = loadCatalogue().flatMap((c) => c.items).find((i) => i.id === req.params.itemId);
      await emit(tenantId, "task.updated", { task: req.params.itemId, name: task?.name ?? req.params.itemId, source: "portal", status: row!.status });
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
      if (!allowed(mime)) throw new AppError(415, "bad_request", "Tipo de archivo no permitido");
      const body = req.body as Buffer;
      if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError(400, "bad_request", "Archivo vacío");
      try {
        assertSafeSvg(mime, body);
      } catch {
        throw new AppError(400, "unsafe_svg", "El SVG no es seguro: no puede tener scripts, eventos, foreignObject ni referencias externas.");
      }
      const row = await saveChecklistFile({ tenantId, itemId: req.params.itemId, fieldId: req.params.fieldId, name, mime, body, userId: req.auth.id }, (err, n) => req.log.warn({ err, name: n }, "text extraction failed"));
      await record(getDb(), tenantId, req.params.itemId, userActor(req.auth), [{ kind: "file", fieldId: `${req.params.itemId}/${req.params.fieldId}`, oldValue: null, newValue: name }]);
      return reply.code(201).send(row);
    },
  );

  const fileRow = async (id: string, auth: Parameters<typeof assertTenant>[0]) => {
    const [row] = await getDb().select().from(checklistFiles).where(and(eq(checklistFiles.id, id), isNull(checklistFiles.deletedAt)));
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
    await removeChecklistFile(row);
    await record(getDb(), row.tenantId, row.itemId, userActor(req.auth), [{ kind: "file", fieldId: `${row.itemId}/${row.fieldId}`, oldValue: row.name, newValue: null }]);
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
      const { tenantId } = req.body;
      const data = await opts.deps().audit.collect({ tenantId, target: { site }, quick: true, crawl: true });
      const crawled = data.find((d) => d.source === "site.pages")?.data as SiteFindings | { error: string } | undefined;
      const { pages, ...found } = crawled && "pages" in crawled ? crawled : { pages: [], social: {}, emails: [], phones: [], whatsapp: [] };
      // The pages' text is kept for a later AI step; the answer carries only what the portal fills in.
      if (pages.length) {
        await getDb().transaction(async (tx) => {
          await tx.delete(sitePages).where(eq(sitePages.tenantId, tenantId));
          await tx.insert(sitePages).values(pages.map((p) => ({ tenantId, ...p })));
        });
      }
      const checks = presenceChecks(data.filter((d) => d.source !== "site.pages"));
      return {
        url: site,
        checkedAt: new Date().toISOString(),
        ...checks,
        social: [...new Set([...checks.social, ...Object.values(found.social).map((p) => p.url)])],
        found: { ...found, pages: pages.map(({ url, kind, title }) => ({ url, kind, title })) },
      };
    },
  );

  // The AI plan: the portal sends the profile and the tasks that apply; the text of the website and of the
  // uploaded documents is added here, since it never leaves the server. It runs as a presence-plan job.
  app.post(
    "/checklist/plan",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
      schema: { body: z.object({ tenantId: z.uuid(), perfil: z.string().max(4000), tareas: z.string().min(1).max(60_000) }) },
    },
    async (req, reply) => {
      const { tenantId, perfil, tareas } = req.body;
      assertTenant(req.auth, tenantId);
      await requireAi(req.auth, tenantId);
      await autoVersion(tenantId, "before_plan", req.auth.id);
      const job = await createJob(opts.deps(), { tenantId, workflowId: "presence-plan", input: { perfil, tareas, ...(await planSources(tenantId)) }, userId: req.auth.id });
      return reply.code(201).send(job);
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
