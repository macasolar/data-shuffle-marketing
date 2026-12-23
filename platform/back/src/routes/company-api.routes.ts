// A company's API access in the portal: its keys, and the history of what keys and connections changed (with undo).
// Owners and editors of the company (and the platform admin) manage all of it.
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { type AuthUser, isPlatformAdmin, requireRole } from "../auth/guards.js";
import { createDecision, DecisionBody, DecisionPatch, deleteDecision, listDecisions, updateDecision } from "../api/decisions.js";
import { createManualVersion, diffVersions, listChanges, listVersions, restoreVersion, userActor } from "../api/history.js";
import { newApiKey } from "../billing/api-keys.js";
import { entitlementsOf, ownerOf } from "../billing/plans.js";
import { getDb } from "../db/client.js";
import { apiKeys, changes, checklistProgress, users, WEBHOOK_EVENTS, webhooks } from "../db/schema.js";
import { AppError, forbidden, notFound, ownerRequired, planLimit } from "../errors.js";
import { roleIn } from "./companies.routes.js";
import { checkWebhookUrl, ping } from "../webhooks/webhooks.js";
import { idParams } from "./shared.js";

const MAX_ACTIVE_KEYS = 20;
const keyParams = idParams.extend({ keyId: z.uuid() });
const changeParams = idParams.extend({ changeId: z.uuid() });

const keyView = (k: typeof apiKeys.$inferSelect, by: { id: string; email: string } | null) => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  scopes: k.scopes,
  createdBy: by,
  lastUsedAt: k.lastUsedAt,
  createdAt: k.createdAt,
  revokedAt: k.revokedAt,
  expiresAt: k.expiresAt,
});

/** The company owner's plan decides, as for the AI; the platform admin is exempt. */
async function assertApiPlan(a: AuthUser, tenantId: string, what: string) {
  if (isPlatformAdmin(a)) return;
  const owner = await ownerOf(tenantId);
  if (!owner) throw notFound("Empresa");
  const e = await entitlementsOf(owner);
  if (!e.limits.api) throw planLimit(`El plan de esta empresa (${e.planName}) no incluye la API. Cambia de plan para ${what}.`);
}

const MAX_WEBHOOKS = 10;
const webhookParams = idParams.extend({ webhookId: z.uuid() });
const webhookView = (w: typeof webhooks.$inferSelect) => ({
  id: w.id,
  url: w.url,
  events: w.events,
  createdAt: w.createdAt,
  lastDeliveryAt: w.lastDeliveryAt,
  lastStatus: w.lastStatus,
  failures: w.failures,
  disabledAt: w.disabledAt,
});

export const companyApiRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  const people = { onRequest: requireRole("member", "platform_admin") };
  const assertPerson = async (a: AuthUser, tenantId: string) => {
    if (!(await roleIn(a, tenantId))) throw forbidden();
  };

  app.get("/companies/:id/api-keys", { ...people, schema: { params: idParams } }, async (req) => {
    await assertPerson(req.auth, req.params.id);
    const rows = await getDb()
      .select({ key: apiKeys, by: { id: users.id, email: users.email } })
      .from(apiKeys)
      .leftJoin(users, eq(users.id, apiKeys.createdBy))
      .where(eq(apiKeys.tenantId, req.params.id))
      .orderBy(desc(apiKeys.createdAt));
    return rows.map((r) => keyView(r.key, r.by?.id ? r.by : null));
  });

  app.post("/companies/:id/api-keys", { ...people, schema: { params: idParams, body: z.object({ name: z.string().trim().min(1).max(80), write: z.boolean() }) } }, async (req, reply) => {
    const tenantId = req.params.id;
    await assertPerson(req.auth, tenantId);
    await assertApiPlan(req.auth, tenantId, "crear claves");
    const db = getDb();
    const [active] = await db.select({ n: count() }).from(apiKeys).where(and(eq(apiKeys.tenantId, tenantId), isNull(apiKeys.revokedAt)));
    if ((active?.n ?? 0) >= MAX_ACTIVE_KEYS) throw new AppError(409, "too_many_keys", `La empresa ya tiene ${MAX_ACTIVE_KEYS} claves activas. Revoca alguna para crear otra.`);
    const k = newApiKey();
    const [row] = await db
      .insert(apiKeys)
      .values({ userId: req.auth.id, createdBy: req.auth.id, tenantId, name: req.body.name, prefix: k.prefix, keyHash: k.hash, scopes: req.body.write ? ["read", "write"] : ["read"] })
      .returning();
    return reply.code(201).send({ key: keyView(row!, { id: req.auth.id, email: req.auth.email }), secret: k.secret });
  });

  // Revoking is always allowed (also after a downgrade), to any owner or editor of the company.
  app.delete("/companies/:id/api-keys/:keyId", { ...people, schema: { params: keyParams } }, async (req, reply) => {
    await assertPerson(req.auth, req.params.id);
    const rows = await getDb()
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, req.params.keyId), eq(apiKeys.tenantId, req.params.id), isNull(apiKeys.revokedAt)))
      .returning({ id: apiKeys.id });
    if (!rows.length) throw notFound("Clave");
    return reply.code(204).send();
  });

  // ---------- webhooks: signed POSTs to the company's own URL ----------
  app.get("/companies/:id/webhooks", { ...people, schema: { params: idParams } }, async (req) => {
    await assertPerson(req.auth, req.params.id);
    return (await getDb().select().from(webhooks).where(eq(webhooks.tenantId, req.params.id)).orderBy(desc(webhooks.createdAt))).map(webhookView);
  });

  app.post(
    "/companies/:id/webhooks",
    { ...people, schema: { params: idParams, body: z.object({ url: z.string().trim().min(8).max(500), events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length) }) } },
    async (req, reply) => {
      const tenantId = req.params.id;
      await assertPerson(req.auth, tenantId);
      await assertApiPlan(req.auth, tenantId, "crear webhooks");
      const url = checkWebhookUrl(req.body.url);
      if (!url.ok) throw new AppError(400, "invalid_url", url.reason);
      const db = getDb();
      const [have] = await db.select({ n: count() }).from(webhooks).where(eq(webhooks.tenantId, tenantId));
      if ((have?.n ?? 0) >= MAX_WEBHOOKS) throw new AppError(409, "too_many_webhooks", `La empresa ya tiene ${MAX_WEBHOOKS} webhooks. Borra alguno para crear otro.`);
      const secret = `whsec_${randomBytes(24).toString("base64url")}`;
      const [row] = await db.insert(webhooks).values({ tenantId, url: url.url.toString(), events: [...new Set(req.body.events)], secret, createdBy: req.auth.id }).returning();
      return reply.code(201).send({ webhook: webhookView(row!), secret });
    },
  );

  // Deleting is always allowed (also after a downgrade).
  app.delete("/companies/:id/webhooks/:webhookId", { ...people, schema: { params: webhookParams } }, async (req, reply) => {
    await assertPerson(req.auth, req.params.id);
    const rows = await getDb().delete(webhooks).where(and(eq(webhooks.id, req.params.webhookId), eq(webhooks.tenantId, req.params.id))).returning({ id: webhooks.id });
    if (!rows.length) throw notFound("Webhook");
    return reply.code(204).send();
  });

  app.post("/companies/:id/webhooks/:webhookId/test", { ...people, config: { rateLimit: { max: 10, timeWindow: "1 minute" } }, schema: { params: webhookParams } }, async (req, reply) => {
    await assertPerson(req.auth, req.params.id);
    const [w] = await getDb().select({ id: webhooks.id, tenantId: webhooks.tenantId }).from(webhooks).where(and(eq(webhooks.id, req.params.webhookId), eq(webhooks.tenantId, req.params.id)));
    if (!w) throw notFound("Webhook");
    await ping(w);
    return reply.code(204).send();
  });

  app.get(
    "/companies/:id/changes",
    { ...people, schema: { params: idParams, querystring: z.object({ before: z.iso.datetime({ offset: true }).optional(), actor: z.enum(["user", "key", "connection"]).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }) } },
    async (req) => {
      await assertPerson(req.auth, req.params.id);
      const { before, limit, actor } = req.query;
      return listChanges(req.params.id, { before: before ? new Date(before) : undefined, actor, limit });
    },
  );

  // ---------- decisions log: owners and editors read and write ----------
  const decisionParams = idParams.extend({ decisionId: z.uuid() });
  app.get("/companies/:id/decisions", { ...people, schema: { params: idParams } }, async (req) => {
    await assertPerson(req.auth, req.params.id);
    return listDecisions(req.params.id);
  });
  app.post("/companies/:id/decisions", { ...people, schema: { params: idParams, body: DecisionBody } }, async (req, reply) => {
    await assertPerson(req.auth, req.params.id);
    return reply.code(201).send(await createDecision(req.params.id, userActor(req.auth), req.body));
  });
  app.patch("/companies/:id/decisions/:decisionId", { ...people, schema: { params: decisionParams, body: DecisionPatch } }, async (req) => {
    await assertPerson(req.auth, req.params.id);
    return updateDecision(req.params.id, userActor(req.auth), req.params.decisionId, req.body);
  });
  app.delete("/companies/:id/decisions/:decisionId", { ...people, schema: { params: decisionParams } }, async (req, reply) => {
    await assertPerson(req.auth, req.params.id);
    await deleteDecision(req.params.id, userActor(req.auth), req.params.decisionId);
    return reply.code(204).send();
  });

  // ---------- versions: saved copies of the guide to compare and restore ----------
  const versionParams = idParams.extend({ versionId: z.uuid() });
  app.get("/companies/:id/versions", { ...people, schema: { params: idParams } }, async (req) => {
    await assertPerson(req.auth, req.params.id);
    return listVersions(req.params.id);
  });

  app.post("/companies/:id/versions", { ...people, schema: { params: idParams, body: z.object({ name: z.string().trim().min(1).max(120) }) } }, async (req, reply) => {
    await assertPerson(req.auth, req.params.id);
    return reply.code(201).send(await createManualVersion(req.params.id, req.body.name, req.auth.id));
  });

  app.get("/companies/:id/versions/:versionId/diff", { ...people, schema: { params: versionParams, querystring: z.object({ to: z.string().max(40).optional() }) } }, async (req) => {
    await assertPerson(req.auth, req.params.id);
    const to = req.query.to;
    if (to && to !== "current" && !z.uuid().safeParse(to).success) throw new AppError(400, "bad_request", "El parámetro to debe ser un id de versión o current");
    return diffVersions(req.params.id, req.params.versionId, to, "es");
  });

  app.post("/companies/:id/versions/:versionId/restore", { ...people, schema: { params: versionParams, body: z.object({ section: z.string().min(1).max(80).optional() }).optional() } }, async (req) => {
    if ((await roleIn(req.auth, req.params.id)) !== "owner") throw ownerRequired();
    return restoreVersion(req.params.id, req.params.versionId, { actor: userActor(req.auth), userId: req.auth.id, section: req.body?.section });
  });

  // Puts the old value back, but only while the field (or status, or note) still holds what that change wrote.
  app.post("/companies/:id/changes/:changeId/undo", { ...people, schema: { params: changeParams } }, async (req, reply) => {
    const tenantId = req.params.id;
    await assertPerson(req.auth, tenantId);
    await getDb().transaction(async (tx) => {
      const [c] = await tx.select().from(changes).where(and(eq(changes.id, req.params.changeId), eq(changes.tenantId, tenantId))).for("update");
      if (!c) throw notFound("Cambio");
      if (c.undoneAt) throw new AppError(409, "already_undone", "Este cambio ya se deshizo");
      if (c.kind === "file" || c.kind === "context" || c.kind === "decision") throw new AppError(409, "not_undoable", c.kind === "file" ? "Los archivos no se deshacen: sube o borra el archivo desde la tarea" : c.kind === "decision" ? "Las decisiones no se deshacen: edita la decisión" : "El contexto del negocio no se deshace: edita el texto");
      const [row] = await tx
        .select()
        .from(checklistProgress)
        .where(and(eq(checklistProgress.tenantId, tenantId), eq(checklistProgress.itemId, c.taskId)))
        .for("update");
      const next = { status: row?.status ?? "pending", note: row?.note ?? null, values: { ...(row?.values ?? {}) } };
      const local = c.fieldId?.slice(c.fieldId.indexOf("/") + 1) ?? "";
      const now = c.kind === "value" ? (next.values[local] ?? null) : c.kind === "status" ? next.status : next.note;
      if (now !== c.newValue) throw new AppError(409, "changed_since", "Cambió después de este cambio, así que ya no se puede deshacer");
      if (c.kind === "status") next.status = c.oldValue as typeof next.status;
      else if (c.kind === "note") next.note = c.oldValue;
      else if (c.oldValue === null) delete next.values[local];
      else next.values[local] = c.oldValue;
      const set = { ...next, updatedBy: req.auth.id, updatedAt: new Date() };
      await tx.insert(checklistProgress).values({ tenantId, itemId: c.taskId, ...set }).onConflictDoUpdate({ target: [checklistProgress.tenantId, checklistProgress.itemId], set });
      await tx.update(changes).set({ undoneAt: new Date(), undoneBy: req.auth.id }).where(eq(changes.id, c.id));
    });
    return reply.code(204).send();
  });
};
