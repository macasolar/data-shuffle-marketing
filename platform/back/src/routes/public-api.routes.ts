// Public API (/api/v1, documented by OpenAPI) and the MCP server (/api/mcp), both with API keys: reads, and writes with the write scope.
import multipart from "@fastify/multipart";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { jsonSchemaTransform } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { rateKey, requireApiKey } from "../api/auth.js";
import * as ai from "../api/ai.js";
import * as cat from "../api/catalogue.js";
import * as dec from "../api/decisions.js";
import { assertDomainRate, checkDomain, DomainCheck } from "../api/domain-check.js";
import * as content from "../api/content.js";
import * as up from "../api/uploads.js";
import { config } from "../config.js";
import * as svc from "../api/service.js";
import * as ver from "../api/versions.js";
import * as w from "../api/write.js";
import { profileQuestions } from "../api/profile-rules.js";
import { KIT_ITEM } from "../api/kit-slots.js";
import { MAX_FILE_BYTES, mimeFromName } from "../media/checklist-files.js";
import { AppError } from "../errors.js";
import { englishError, englishErrors } from "../api/english.js";
import { mcpMetadataUrl } from "./oauth.routes.js";
import { idParams } from "./shared.js";

// MCP files travel as base64 inside the JSON body: 16 MB of body holds about 12 MB of file.
const MCP_BODY_LIMIT = 16 * 1024 * 1024;
const MCP_MAX_FILE_BYTES = Math.min(MAX_FILE_BYTES, 11 * 1024 * 1024);
const rateLimit = { rateLimit: { max: Number(process.env.API_RATE_LIMIT ?? 60), timeWindow: "1 minute", keyGenerator: rateKey } };
const security = [{ bearer: [] }];
const companyParams = idParams;
const taskParams = idParams.extend({ taskId: z.string().min(1).max(80) });
const langQuery = z.object({ lang: z.enum(["en", "es"]).default("en").describe("Language of the texts") });

// The docs in English (the default) and Spanish: each route's summary, keyed by an id.
const INFO = {
  en: "API to read and update your companies' online presence (writes need a key or connection with write access). Authenticate with an API key or an OAuth token: `Authorization: Bearer dsk_live_...`. Create keys in the portal, under \"API y MCP\". Errors come as `{ error: { code, message } }`, in English.\n\n## Webhooks\nCreate webhooks in the portal (company settings, API). Events: `task.updated`, `plan.ready`, `job.finished`, `version.created`. Each delivery is a POST with JSON `{ id, event, company_id, at, data }` and the header `X-DSM-Signature: sha256=<hex>`, the HMAC-SHA256 of the raw body using the webhook secret (`whsec_...`, shown once). Check it before trusting the body. Answer 2xx within 10 seconds; failures are retried 3 times and a webhook that fails 20 times in a row is disabled.",
  es: "API para leer y actualizar la presencia en línea de tus empresas (escribir requiere una clave o conexión con permiso de escritura). Autenticación con una clave de API o un token OAuth: `Authorization: Bearer dsk_live_...`. Las claves se crean en el portal, en \"API y MCP\".\n\n## Webhooks\nSe crean en el portal (ajustes de la empresa, API). Eventos: `task.updated`, `plan.ready`, `job.finished`, `version.created`. Cada entrega es un POST con JSON `{ id, event, company_id, at, data }` y la cabecera `X-DSM-Signature: sha256=<hex>`, el HMAC-SHA256 del cuerpo sin modificar con el secreto del webhook (`whsec_...`, se muestra una sola vez). Verifícala antes de confiar en el cuerpo. Responde 2xx en menos de 10 segundos; los fallos se reintentan 3 veces y un webhook que falla 20 veces seguidas se desactiva.",
};
const DOCS = {
  companies: { en: "Companies the key can reach", es: "Empresas a las que da acceso la clave" },
  profile: { en: "A company's profile", es: "Perfil de una empresa" },
  facts: { en: "Saved business facts: context and each task's values", es: "Datos guardados del negocio: contexto y valores de cada tarea" },
  plan: { en: "Latest online presence plan (or null)", es: "Último plan de presencia (o null)" },
  tasks: { en: "Catalogue tasks with the company's progress", es: "Tareas del catálogo con el avance de la empresa" },
  task: { en: "One task with its steps and saved values", es: "Una tarea con sus pasos y lo guardado" },
  catalogue: { en: "The guide: groups, sections and tasks (no fields)", es: "La guía: grupos, secciones y tareas (sin campos)" },
  section: { en: "One section with its tasks and their fields (id, name, type, limits)", es: "Una sección con sus tareas y sus campos (id, nombre, tipo, límites)" },
  catalogueTask: { en: "One task with its steps and fields (id, name, type, limits)", es: "Una tarea con sus pasos y sus campos (id, nombre, tipo, límites)" },
  getSection: { en: "A section's tasks with status, note and values", es: "Las tareas de una sección con estado, nota y valores" },
  patchTask: { en: "Update a task: status, note and field values (only what you send changes, null clears). Supports If-Match and Idempotency-Key", es: "Actualiza una tarea: estado, nota y valores de campos (solo cambia lo que envías, null borra). Admite If-Match e Idempotency-Key" },
  putField: { en: "Set or clear one field by id, name or alias; a copy field also takes `field@lang` for the company's other languages. Supports If-Match and Idempotency-Key", es: "Fija o borra un campo por id, nombre o alias; un campo de texto público acepta también `campo@idioma` para los otros idiomas de la empresa. Admite If-Match e Idempotency-Key" },
  patchSection: { en: "Update several tasks of a section, all or nothing. Supports Idempotency-Key", es: "Actualiza varias tareas de una sección, todas o ninguna. Admite Idempotency-Key" },
  uploadFile: { en: "Upload a file (multipart, field \"file\") to a file field. Needs write access", es: "Sube un archivo (multipart, campo \"file\") a un campo de archivos. Requiere permiso de escritura" },
  createUploadUrl: { en: "Make a single-use link (15 minutes) to PUT the raw bytes of a file to a brand kit slot or a task file field: curl -T file URL. Needs write access", es: "Crea un enlace de un solo uso (15 minutos) para enviar con PUT los bytes de un archivo a un espacio del kit de marca o a un campo de archivos: curl -T archivo URL. Requiere permiso de escritura" },
  uploadFromUrl: { en: "Have the server download a file from an https URL (public addresses only, up to 3 redirects, 10 seconds) into a brand kit slot or a task file field. Needs write access", es: "Hace que el servidor descargue un archivo de una URL https (solo direcciones públicas, hasta 3 redirecciones, 10 segundos) a un espacio del kit de marca o a un campo de archivos. Requiere permiso de escritura" },
  deleteFile: { en: "Delete a file of a field. Needs write access", es: "Borra un archivo de un campo. Requiere permiso de escritura" },
  uploadKitFile: { en: "Upload a file (multipart, field \"file\") to a brand kit file slot (logo-primary, logo-dark, logo-symbol, logo-vector, favicon, app-icon, profile-picture...). A single slot that has its file answers 409: delete it first. Needs write access", es: "Sube un archivo (multipart, campo \"file\") a un espacio de archivos del kit de marca (logo-primary, logo-dark, logo-symbol, logo-vector, favicon, app-icon, profile-picture...). Un espacio de un solo archivo que ya lo tiene responde 409: bórralo antes. Requiere permiso de escritura" },
  deleteKitFile: { en: "Delete a brand kit file. Needs write access", es: "Borra un archivo del kit de marca. Requiere permiso de escritura" },
  getKit: { en: "The brand kit: text values, the list of slots and, per file slot, its accepted types and files", es: "El kit de marca: valores de texto, la lista de espacios y, en cada espacio de archivos, los tipos aceptados y sus archivos" },
  patchKit: { en: "Update the brand kit's text slots (voice, rules, colours as JSON, fonts); null clears", es: "Actualiza los espacios de texto del kit de marca (voz, reglas, colores en JSON, fuentes); null borra" },
  patchProfile: { en: "Update the business profile answers (type, goal, networks...); null clears", es: "Actualiza las respuestas del perfil del negocio (tipo, objetivo, redes...); null borra" },
  getContext: { en: "The free-text business context the AI reads", es: "El contexto del negocio en texto libre que lee la IA" },
  putContext: { en: "Replace the business context. Needs write access", es: "Reemplaza el contexto del negocio. Requiere permiso de escritura" },
  taskAi: { en: "Start the AI for a task (paid plans): drafts its text fields, or explains what to do. Answers with a job id", es: "Inicia la IA para una tarea (planes de pago): redacta sus campos de texto o explica qué hacer. Responde con un id de trabajo" },
  startPlan: { en: "Start the AI online presence plan (paid plans). Answers with a job id", es: "Inicia el plan de presencia con IA (planes de pago). Responde con un id de trabajo" },
  getJob: { en: "Status and output of an AI job", es: "Estado y resultado de un trabajo de IA" },
  applyJob: { en: "Save the texts a finished task draft suggested into the task (history included)", es: "Guarda en la tarea los textos que sugirió un borrador terminado (con historial)" },
  prompt: { en: "A ready-made prompt to paste into any AI assistant for this task", es: "Un prompt listo para pegar en cualquier asistente de IA para esta tarea" },
  listVersions: { en: "Saved versions of the company's guide, newest first (kept 30 days on the free plan, 1 year on paid plans, unlimited on agency)", es: "Versiones guardadas de la guía de la empresa, la más nueva primero (30 días en el plan gratis, 1 año en los de pago, sin límite en agencia)" },
  createVersion: { en: "Save a version of everything the company wrote in the guide. Needs write access", es: "Guarda una versión de todo lo que la empresa escribió en la guía. Requiere permiso de escritura" },
  diffVersion: { en: "What differs between a version and another one (or the current state): by section, task and field", es: "En qué se diferencia una versión de otra (o del estado actual): por sección, tarea y campo" },
  restoreVersion: { en: "Restore a version (all, or one section). Writes the differences as normal changes after saving a before_restore version. Needs write access and an owner of the company", es: "Restaura una versión (toda, o una sección). Escribe las diferencias como cambios normales tras guardar una versión before_restore. Requiere permiso de escritura y ser dueño de la empresa" },
  domainCheck: { en: "Check with the public registry (RDAP) whether a domain looks free, is registered or could not be checked. Never confirms availability: only buying does", es: "Revisa en el registro público (RDAP) si un dominio parece libre, está registrado o no se pudo revisar. Nunca confirma la disponibilidad: solo comprarlo la confirma" },
  listDecisions: { en: "The company's decisions log (what was decided and why), newest first", es: "El registro de decisiones de la empresa (qué se decidió y por qué), la más nueva primero" },
  addDecision: { en: "Record a decision (title, body, status decided, proposed or rejected). Needs write access", es: "Registra una decisión (título, texto, estado decided, proposed o rejected). Requiere permiso de escritura" },
  patchDecision: { en: "Edit a decision: title, body or status. Needs write access", es: "Edita una decisión: título, texto o estado. Requiere permiso de escritura" },
  deleteDecision: { en: "Delete a decision (kept in the history). Needs write access", es: "Borra una decisión (queda en el historial). Requiere permiso de escritura" },
  usage: { en: "The key's requests today and this month", es: "Solicitudes de la clave hoy y este mes" },
} as const;
const ES_SUMMARY = new Map<string, string>(Object.values(DOCS).map((d) => [d.en, d.es]));

/** The Spanish document: the English one with its texts swapped. */
export function spanishDoc(doc: { info: { description?: string }; paths?: Record<string, Record<string, { summary?: string }>> }) {
  const es = structuredClone(doc);
  es.info.description = INFO.es;
  for (const ops of Object.values(es.paths ?? {})) for (const op of Object.values(ops)) if (op.summary) op.summary = ES_SUMMARY.get(op.summary) ?? op.summary;
  return es;
}

export const publicApiRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app, opts) => {
  await app.register(swagger, {
    openapi: {
      info: { title: "Iapuru API", version: "1.0.0", description: INFO.en },
      components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
    },
    transform: jsonSchemaTransform,
  });
  // indexPrefix: this plugin sits under the /api prefix, and the page links its assets by absolute path.
  // `urls` adds a language selector to the top bar (and wins over the plugin's own single url).
  const urls = [
    { url: "/api/v1/openapi.json", name: "English" },
    { url: "/api/v1/openapi.es.json", name: "Español" },
  ];
  await app.register(swaggerUi, { routePrefix: "/v1/docs", indexPrefix: "/api", uiConfig: { urls, "urls.primaryName": "English" } as object, staticCSP: true });
  app.get("/v1/openapi.json", { schema: { hide: true } }, async () => app.swagger());
  app.get("/v1/openapi.es.json", { schema: { hide: true } }, async () => spanishDoc(app.swagger() as Parameters<typeof spanishDoc>[0]));

  // Everything below needs a key; the docs above do not.
  const v1Routes: FastifyPluginAsyncZod = async (v1) => {
    v1.addHook("onRequest", requireApiKey("api"));
    v1.addHook("onSend", englishErrors);
    await v1.register(multipart, { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 } });
    const base = { config: rateLimit };
    // Each AI start costs money: a key may start 10 an hour on top of the daily quota.
    const aiLimit = { config: { rateLimit: { ...rateLimit.rateLimit, max: 10, timeWindow: "1 hour" } } };
    const tag = (summary: string) => ({ tags: ["v1"], summary, security });

    v1.get("/v1/companies", { ...base, schema: { ...tag(DOCS.companies.en), response: { 200: z.array(svc.Company) } } }, (req) => svc.companiesOfKey(req.key));
    v1.get(
      "/v1/companies/:id",
      { ...base, schema: { ...tag(DOCS.profile.en), params: companyParams, response: { 200: svc.Company.extend({ profile: z.record(z.string(), z.string()) }) } } },
      (req) => svc.getProfile(req.key, req.params.id),
    );
    v1.get(
      "/v1/companies/:id/facts",
      { ...base, schema: { ...tag(DOCS.facts.en), params: companyParams, response: { 200: svc.BusinessFacts } } },
      (req) => svc.getBusinessFacts(req.key, req.params.id),
    );
    v1.get("/v1/companies/:id/plan", { ...base, schema: { ...tag(DOCS.plan.en), params: companyParams, response: { 200: svc.Plan.nullable() } } }, (req) => svc.getPlan(req.key, req.params.id));
    v1.get(
      "/v1/companies/:id/tasks",
      { ...base, schema: { ...tag(DOCS.tasks.en), params: companyParams, querystring: z.object({ status: svc.Status.optional(), section: z.string().optional().describe("Section id or name"), applies: z.stringbool().optional().describe("true or false: only tasks the business profile keeps or rules out") }), response: { 200: z.array(svc.TaskSummary) } } },
      (req) => svc.listTasks(req.key, req.params.id, req.query.status, req.query.section, req.query.applies),
    );
    v1.get(
      "/v1/companies/:id/tasks/:taskId",
      { ...base, schema: { ...tag(DOCS.task.en), params: taskParams, response: { 200: svc.TaskDetail } } },
      async (req, reply) => {
        const task = await svc.getTask(req.key, req.params.id, req.params.taskId);
        void reply.headers({ ...cat.aliasHeaders(cat.resolve("task", req.params.taskId)), etag: w.etagOf(task) });
        return task;
      },
    );
    v1.get(
      "/v1/companies/:id/sections/:section",
      { ...base, schema: { ...tag(DOCS.getSection.en), params: companyParams.extend({ section: z.string().min(1).max(80) }), response: { 200: svc.SectionState } } },
      (req, reply) => {
        void reply.headers(cat.aliasHeaders(cat.resolve("section", req.params.section)));
        return svc.getSection(req.key, req.params.id, req.params.section);
      },
    );

    // ---------- writes: need the write scope; every write counts in the daily quota like a read ----------
    type Out = { used: Parameters<typeof cat.aliasHeaders>; body: unknown; etag?: string; status?: number };
    const header = (req: FastifyRequest, name: string) => (typeof req.headers[name] === "string" ? (req.headers[name] as string) : undefined);
    const write = async (req: FastifyRequest, reply: FastifyReply, run: () => Promise<Out>) => {
      const out = await w.idempotent(req.key, header(req, "idempotency-key")?.slice(0, 200), `${req.method} ${req.url} ${JSON.stringify(req.body)}`, async () => {
        const { used, body, etag, status } = await run();
        return { status: status ?? 200, body, headers: { ...cat.aliasHeaders(...used), ...(etag && { etag }) } };
      });
      return reply.code(out.status).headers(out.headers).send(out.body);
    };
    const taskOut = ({ used, task }: Awaited<ReturnType<typeof w.patchTask>>): Out => ({ used, body: task, etag: w.etagOf(task) });
    const headers = z.object({ "if-match": z.string().max(200).optional(), "idempotency-key": z.string().max(200).optional() });
    v1.patch(
      "/v1/companies/:id/tasks/:taskId",
      { ...base, schema: { ...tag(DOCS.patchTask.en), headers, params: taskParams, body: w.Patch, response: { 200: svc.TaskDetail } } },
      (req, reply) => write(req, reply, async () => taskOut(await w.patchTask(req.key, req.params.id, req.params.taskId, req.body, header(req, "if-match")))),
    );
    v1.put(
      "/v1/companies/:id/fields/:field",
      { ...base, schema: { ...tag(DOCS.putField.en), headers, params: companyParams.extend({ field: z.string().min(1).max(160) }), body: z.strictObject({ value: z.string().nullable() }), response: { 200: svc.TaskDetail } } },
      (req, reply) => write(req, reply, async () => taskOut(await w.putField(req.key, req.params.id, req.params.field, req.body.value, header(req, "if-match")))),
    );
    v1.patch(
      "/v1/companies/:id/sections/:section",
      { ...base, schema: { ...tag(DOCS.patchSection.en), headers, params: companyParams.extend({ section: z.string().min(1).max(80) }), body: w.SectionPatch, response: { 200: svc.SectionState } } },
      (req, reply) =>
        write(req, reply, async () => {
          const { used, section } = await w.patchSection(req.key, req.params.id, req.params.section, req.body);
          return { used, body: section };
        }),
    );

    // ---------- files, brand kit, profile, context ----------
    const field = companyParams.extend({ taskId: z.string().min(1).max(80), field: z.string().min(1).max(160) });
    v1.post(
      "/v1/companies/:id/tasks/:taskId/fields/:field/files",
      { ...base, schema: { ...tag(DOCS.uploadFile.en), consumes: ["multipart/form-data"], params: field, response: { 201: svc.FileView } } },
      async (req, reply) => {
        const part = await req.file();
        if (!part) throw new AppError(400, "bad_request", "Send the file as multipart/form-data.");
        const out = await content.uploadFile(req.key, req.params.id, req.params.taskId, req.params.field, { name: part.filename, mime: part.mimetype, body: await part.toBuffer() });
        return reply.code(201).send(out);
      },
    );
    const uploadTarget = z.string().min(1).max(200).describe('"kit:<slot>" or a task file field "task/field" (or its name)');
    v1.post(
      "/v1/companies/:id/upload-urls",
      { ...base, schema: { ...tag(DOCS.createUploadUrl.en), params: companyParams, body: z.strictObject({ target: uploadTarget, filename: z.string().min(1).max(200), mime: z.string().max(100).optional() }) } },
      async (req, reply) => reply.code(201).send(await up.createUploadUrl(req.key, req.params.id, req.body.target, req.body.filename, req.body.mime)),
    );
    v1.post(
      "/v1/companies/:id/files/from-url",
      { ...base, schema: { ...tag(DOCS.uploadFromUrl.en), params: companyParams, body: z.strictObject({ target: uploadTarget, url: z.string().min(1).max(2000), filename: z.string().min(1).max(200).optional() }) } },
      async (req, reply) => reply.code(201).send(await up.uploadFromUrl(req.key, req.params.id, req.body.target, req.body.url, req.body.filename)),
    );
    v1.delete(
      "/v1/companies/:id/tasks/:taskId/fields/:field/files/:fileId",
      { ...base, schema: { ...tag(DOCS.deleteFile.en), params: field.extend({ fileId: z.uuid() }) } },
      async (req, reply) => {
        await content.deleteFieldFile(req.key, req.params.id, req.params.taskId, req.params.field, req.params.fileId);
        return reply.code(204).send();
      },
    );
    v1.post(
      "/v1/companies/:id/brand-kit/files/:slot",
      { ...base, schema: { ...tag(DOCS.uploadKitFile.en), consumes: ["multipart/form-data"], params: companyParams.extend({ slot: z.string().min(1).max(60) }) } },
      async (req, reply) => {
        const part = await req.file();
        if (!part) throw new AppError(400, "bad_request", "Send the file as multipart/form-data.");
        return reply.code(201).send(await content.uploadKitFile(req.key, req.params.id, req.params.slot, { name: part.filename, mime: part.mimetype, body: await part.toBuffer() }));
      },
    );
    v1.delete(
      "/v1/companies/:id/brand-kit/files/:fileId",
      { ...base, schema: { ...tag(DOCS.deleteKitFile.en), params: companyParams.extend({ fileId: z.uuid() }) } },
      async (req, reply) => {
        await content.deleteFile(req.key, req.params.id, req.params.fileId, { itemId: KIT_ITEM });
        return reply.code(204).send();
      },
    );
    v1.get("/v1/companies/:id/brand-kit", { ...base, schema: { ...tag(DOCS.getKit.en), params: companyParams } }, (req) => content.getBrandKit(req.key, req.params.id));
    v1.patch(
      "/v1/companies/:id/brand-kit",
      { ...base, schema: { ...tag(DOCS.patchKit.en), headers, params: companyParams, body: content.KitPatch } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await content.patchBrandKit(req.key, req.params.id, req.body) })),
    );
    v1.patch(
      "/v1/companies/:id/profile",
      { ...base, schema: { ...tag(DOCS.patchProfile.en), headers, params: companyParams, body: content.ProfilePatch } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await content.patchProfile(req.key, req.params.id, req.body) })),
    );
    v1.get("/v1/companies/:id/context", { ...base, schema: { ...tag(DOCS.getContext.en), params: companyParams } }, (req) => content.getContext(req.key, req.params.id));
    v1.put(
      "/v1/companies/:id/context",
      { ...base, schema: { ...tag(DOCS.putContext.en), headers, params: companyParams, body: z.strictObject({ context: z.string() }) } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await content.putContext(req.key, req.params.id, req.body.context) })),
    );

    // ---------- versions ----------
    const versionParams = companyParams.extend({ versionId: z.uuid() });
    v1.get("/v1/companies/:id/versions", { ...base, schema: { ...tag(DOCS.listVersions.en), params: companyParams } }, (req) => ver.versionsOf(req.key, req.params.id));
    v1.post(
      "/v1/companies/:id/versions",
      { ...base, schema: { ...tag(DOCS.createVersion.en), headers, params: companyParams, body: ver.VersionBody } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await ver.saveVersion(req.key, req.params.id, req.body), status: 201 })),
    );
    v1.get(
      "/v1/companies/:id/versions/:versionId/diff",
      { ...base, schema: { ...tag(DOCS.diffVersion.en), params: versionParams, querystring: z.object({ to: z.string().max(40).optional().describe("A version id, or current (default)") }) } },
      (req) => ver.compare(req.key, req.params.id, req.params.versionId, req.query.to),
    );
    v1.post(
      "/v1/companies/:id/versions/:versionId/restore",
      { ...base, schema: { ...tag(DOCS.restoreVersion.en), headers, params: versionParams, body: ver.RestoreBody.optional() } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await ver.restore(req.key, req.params.id, req.params.versionId, req.body ?? {}) })),
    );

    // ---------- AI (paid plans, the company owner's plan) ----------
    v1.post(
      "/v1/companies/:id/tasks/:taskId/ai",
      { ...aiLimit, schema: { ...tag(DOCS.taskAi.en), headers, params: taskParams } },
      (req, reply) => write(req, reply, async () => ({ used: [cat.resolve("task", req.params.taskId)], body: await ai.startTaskAi(req.key, opts.deps(), req.params.id, req.params.taskId), status: 202 })),
    );
    v1.post(
      "/v1/companies/:id/plan",
      { ...aiLimit, schema: { ...tag(DOCS.startPlan.en), headers, params: companyParams } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await ai.startPlan(req.key, opts.deps(), req.params.id), status: 202 })),
    );
    v1.get("/v1/jobs/:id", { ...base, schema: { ...tag(DOCS.getJob.en), params: idParams, response: { 200: ai.JobView } } }, (req) => ai.getJob(req.key, req.params.id));
    v1.post(
      "/v1/jobs/:id/apply",
      { ...base, schema: { ...tag(DOCS.applyJob.en), headers, params: idParams, body: ai.ApplyBody } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await ai.applyJob(req.key, req.params.id, req.body ?? {}) })),
    );
    v1.get(
      "/v1/companies/:id/tasks/:taskId/prompt",
      { ...base, schema: { ...tag(DOCS.prompt.en), params: taskParams } },
      (req) => ai.getPrompt(req.key, req.params.id, req.params.taskId),
    );
    v1.get("/v1/catalogue", { ...base, schema: { ...tag(DOCS.catalogue.en), querystring: langQuery, response: { 200: cat.CatalogueDoc } } }, (req) => cat.catalogueDoc(req.query.lang));
    v1.get(
      "/v1/catalogue/sections/:section",
      { ...base, schema: { ...tag(DOCS.section.en), params: z.object({ section: z.string().min(1).max(80) }), querystring: langQuery, response: { 200: cat.SectionDoc } } },
      (req, reply) => {
        const r = cat.resolve("section", req.params.section);
        void reply.headers(cat.aliasHeaders(r));
        return cat.sectionDoc(r.node, req.query.lang);
      },
    );
    v1.get(
      "/v1/catalogue/tasks/:task",
      { ...base, schema: { ...tag(DOCS.catalogueTask.en), params: z.object({ task: z.string().min(1).max(80) }), querystring: langQuery, response: { 200: cat.TaskDoc } } },
      (req, reply) => {
        const r = cat.resolve("task", req.params.task);
        void reply.headers(cat.aliasHeaders(r));
        return cat.taskDoc(r.node, req.query.lang);
      },
    );
    v1.get(
      "/v1/domain-check",
      { ...base, schema: { ...tag(DOCS.domainCheck.en), querystring: z.object({ name: z.string().max(253).describe("Lowercase domain: one name plus extension, like mybusiness.com") }), response: { 200: DomainCheck } } },
      (req) => {
        assertDomainRate(req.key.id);
        return checkDomain(req.query.name);
      },
    );

    // ---------- decisions log ----------
    const decisionParams = companyParams.extend({ decisionId: z.uuid() });
    v1.get("/v1/companies/:id/decisions", { ...base, schema: { ...tag(DOCS.listDecisions.en), params: companyParams, response: { 200: svc.DecisionsList } } }, (req) => dec.listFor(req.key, req.params.id));
    v1.post(
      "/v1/companies/:id/decisions",
      { ...base, schema: { ...tag(DOCS.addDecision.en), headers, params: companyParams, body: dec.DecisionBody, response: { 201: svc.DecisionView } } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await dec.addFor(req.key, req.params.id, req.body), status: 201 })),
    );
    v1.patch(
      "/v1/companies/:id/decisions/:decisionId",
      { ...base, schema: { ...tag(DOCS.patchDecision.en), headers, params: decisionParams, body: dec.DecisionPatch, response: { 200: svc.DecisionView } } },
      (req, reply) => write(req, reply, async () => ({ used: [], body: await dec.updateFor(req.key, req.params.id, req.params.decisionId, req.body) })),
    );
    v1.delete("/v1/companies/:id/decisions/:decisionId", { ...base, schema: { ...tag(DOCS.deleteDecision.en), params: decisionParams } }, async (req, reply) => {
      await dec.removeFor(req.key, req.params.id, req.params.decisionId);
      return reply.code(204).send();
    });
    v1.get("/v1/usage", { ...base, schema: { ...tag(DOCS.usage.en), response: { 200: svc.Usage } } }, (req) => svc.getUsage(req.key));
  };
  await app.register(v1Routes);

  // ---------- MCP: stateless Streamable HTTP, a new server per request ----------
  await app.register(async (mcp) => {
    mcp.addHook("onRequest", requireApiKey("mcp"));
    mcp.addHook("onSend", englishErrors);
    // Tells an OAuth client (claude.ai, ChatGPT) where to start the sign-in (MCP authorization spec).
    mcp.addHook("onSend", async (req, res) => {
      if (res.statusCode === 401) res.header("www-authenticate", `Bearer resource_metadata="${mcpMetadataUrl(req)}"`);
    });
    const reply = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
    const failed = (e: unknown) => {
      if (!(e instanceof AppError)) throw e;
      return { isError: true, content: [{ type: "text" as const, text: englishError(e.code, e.message) }] };
    };
    const tool = <T>(run: () => Promise<T>) => run().then(reply, failed);

    mcp.post("/mcp", { config: rateLimit, bodyLimit: MCP_BODY_LIMIT, schema: { hide: true } }, async (req, res) => {
      const k = req.key;
      const server = new McpServer(
        { name: "iapuru", version: "1.0.0" },
        { instructions: `${k.wizardOnly ? "The plan allows only the profile wizard: create the company (create_company) and fill in the business profile with the person (get_profile_questions, set_profile). The rest of the guide needs another plan. " : ""}Iapuru server version ${config.APP_VERSION}. If a tool mentioned in the docs is missing, ask the person to reconnect (in Claude Code: /mcp, then reconnect).` },
      );
      // An OAuth token on a plan without MCP gets the wizard tools only; the others are dropped after registering.
      const WIZARD_TOOLS = new Set(["list_companies", "create_company", "get_profile_questions", "set_profile", "get_profile", "get_usage", "check_domain"]);
      const registerTool = ((name: string, ...rest: unknown[]) => {
        const t = (server.registerTool as (...a: unknown[]) => { remove(): void })(name, ...rest);
        if (k.wizardOnly && !WIZARD_TOOLS.has(name)) t.remove();
        return t;
      }) as typeof server.registerTool;
      const company = { company_id: z.uuid().describe("Company id (see list_companies)") };
      registerTool("list_companies", { description: "Lists the companies this key or connection can reach." }, () => tool(() => svc.companiesOfKey(k)));
      registerTool(
        "get_business_facts",
        { description: "The business facts saved by the company (name, address, hours, descriptions, social profiles, etc.) and its free-text context. Use them as the source of truth when writing about the business.", inputSchema: company },
        ({ company_id }) => tool(() => svc.getBusinessFacts(k, company_id)),
      );
      registerTool("get_plan", { description: "The company's latest online presence plan. When it has none, returns {plan: null, hint} saying how to start one.", inputSchema: company }, ({ company_id }) =>
        tool(async () => (await svc.getPlan(k, company_id)) ?? { plan: null, hint: "No plan yet. Start one in the portal (Guía > Crear plan con IA) or with the API POST /v1/companies/{id}/plan. There is no MCP tool to start a plan yet; run_task_ai drafts one task at a time." }),
      );
      registerTool(
        "list_tasks",
        { description: "Tasks of the online presence guide with their status for the company.", inputSchema: { ...company, status: svc.Status.optional().describe("pending, done or na"), section: z.string().optional().describe("Section id or name"), applies: z.boolean().optional().describe("true: only tasks that apply to the business; false: only those its profile rules out") } },
        ({ company_id, status, section, applies }) => tool(() => svc.listTasks(k, company_id, status, section, applies)),
      );
      registerTool(
        "get_task",
        { description: "One task with its steps, the longer detail of each step (stepDetails: conditions and options that the step line leaves out, read them), its fields (type text, file or kit; kit fields name their brand kit slots in kit/kitSlot and take upload_file \"kit:<slot>\" or set_brand_kit) and what the company saved in it.", inputSchema: { ...company, task_id: z.string().describe("Task id or name (see list_tasks)") } },
        ({ company_id, task_id }) => tool(() => svc.getTask(k, company_id, task_id)),
      );
      registerTool(
        "get_section",
        { description: "A section's tasks with the company's status, note and saved value of each field (field ids and names included). Use describe_section for the field types and limits.", inputSchema: { ...company, section: z.string().describe("Section id or name") } },
        ({ company_id, section }) => tool(() => svc.getSection(k, company_id, section)),
      );
      registerTool(
        "set_fields",
        {
          description: "Saves field values in one task of the company's presence guide. Only the fields you send change; null clears one. Fields are named by id or name (see describe_section). Needs write access. Text fields only (not files or brand-kit fields); each has a maximum length. Copy fields (\"copy\": true) also take a value per other language of the company as `field@lang` (for example `description@en`); the languages come from the profile's `languages`.",
          inputSchema: { ...company, task: z.string().describe("Task id or name"), values: z.record(z.string(), z.string().nullable()).describe("Field id or name (or `field@lang` for a copy field) -> new text, or null to clear") },
        },
        ({ company_id, task, values }) => tool(async () => (await w.patchTask(k, company_id, task, { values })).task),
      );
      registerTool(
        "set_task_status",
        {
          description: "Sets a task's status (pending, done or na) and optionally its note (null clears the note). Needs write access.",
          inputSchema: { ...company, task: z.string().describe("Task id or name"), status: svc.Status, note: z.string().nullable().optional().describe("Free note; omit to keep the current one") },
        },
        ({ company_id, task, status, note }) => tool(async () => (await w.patchTask(k, company_id, task, { status, note })).task),
      );
      registerTool(
        "describe_section",
        { description: "A section of the guide with its tasks and their fields: id, name, aliases, label, hint, type (text, file or kit), accepted files, maximum length and copy (public copy, also written per other language as `field@lang`). Accepts the section id, name or an old name.", inputSchema: { section: z.string().describe("Section id or name (see GET /v1/catalogue)"), lang: z.enum(["en", "es"]).optional().describe("Language of the texts, default en") } },
        ({ section, lang }) => tool(async () => cat.sectionDoc(cat.resolve("section", section).node, lang ?? "en")),
      );
      registerTool(
        "set_profile",
        { description: "Updates answers of the business profile (type, site, model, sells, visits, stage, goal, customers, bookings, markets, language, team, ads, networks, languages; see get_profile_questions). Values are option ids, networks and languages comma lists; null clears. Set done to 1 when the wizard is finished. Needs write access.", inputSchema: { ...company, values: z.record(z.string(), z.string().nullable()).describe("Profile field -> value, or null to clear") } },
        ({ company_id, values }) => tool(() => content.patchProfile(k, company_id, { values })),
      );
      registerTool("get_profile", { description: "The business profile answers saved for the company and whether the wizard is done.", inputSchema: company }, ({ company_id }) =>
        tool(async () => {
          const p = await svc.getProfile(k, company_id);
          return { ...p, done: Boolean(p.profile.done) };
        }),
      );
      registerTool(
        "create_company",
        { description: "Creates a company owned by the person behind this connection and returns its id. Needs write access.", inputSchema: { name: z.string().trim().min(2).max(120).describe("Name of the business") } },
        ({ name }) => tool(() => content.createCompanyFor(k, name)),
      );
      registerTool(
        "get_profile_questions",
        { description: "The questions of the business profile wizard (options with examples, and when to ask each one), plus how to run it. Ask them in conversation and save the answers with set_profile.", inputSchema: { lang: z.enum(["en", "es"]).optional().describe("Language of the texts, default en") } },
        ({ lang }) => tool(async () => profileQuestions(lang ?? "en")),
      );
      registerTool(
        "set_brand_kit",
        { description: "Updates text slots of the brand kit: voice (tagline, personality, tone, address, emoji, words-use, words-avoid, sample-phrases, hashtags), rules (dos, donts, legal-mentions), usage notes, fonts (font-heading, font-body) and colors (a JSON list of {name, hex, role}). Logos and images are files and cannot be set here. Copy slots (tagline, sample-phrases, hashtags) also take `slot@lang` for the company's other languages. null clears. Needs write access.", inputSchema: { ...company, values: z.record(z.string(), z.string().nullable()).describe("Slot id -> text, or null to clear") } },
        ({ company_id, values }) => tool(() => content.patchBrandKit(k, company_id, { values })),
      );
      registerTool(
        "get_brand_kit",
        { description: "The brand kit: text values, and every slot with its kind, accepted file types and, for file slots, the files it holds. File slots take upload_file with target \"kit:<slot>\".", inputSchema: company },
        ({ company_id }) => tool(() => content.getBrandKit(k, company_id)),
      );
      registerTool(
        "upload_file",
        {
          description: `Uploads a file (base64) to a brand kit file slot or to a file field of a task. target is "kit:<slot>" (logo-primary, logo-dark, logo-symbol, logo-vector (several), favicon, app-icon, profile-picture, covers, photos... see get_brand_kit) or a task file field as "task/field" id or name (see describe_section; fields of type kit use their kit slots). Allowed: images (PNG, JPEG, WebP, GIF, SVG without scripts), short videos, PDFs and documents; the content must match the type and a slot's accepted types. A single-file slot that already has its file answers file_exists: delete_file first. Maximum ${MCP_MAX_FILE_BYTES / 1024 / 1024} MB decoded. For files larger than a few KB prefer create_upload_url or upload_from_url. Needs write access.`,
          inputSchema: {
            ...company,
            target: z.string().min(1).max(200).describe('"kit:<slot>" or a task field "task/field" (or its name)'),
            filename: z.string().min(1).max(200),
            content_base64: z.string().min(1).max(Math.ceil((MCP_MAX_FILE_BYTES * 4) / 3) + 8).describe("The file bytes, base64 encoded"),
            mime: z.string().max(100).optional().describe("Content type; inferred from the file name when omitted"),
          },
        },
        ({ company_id, target, filename, content_base64, mime }) =>
          tool(async () => {
            const b64 = content_base64.replace(/^data:[^,]*;base64,/, "").replace(/\s+/g, "");
            if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 === 1) throw new AppError(400, "invalid_base64", "content_base64 is not valid base64.");
            const body = Buffer.from(b64, "base64");
            if (body.length > MCP_MAX_FILE_BYTES) throw new AppError(413, "too_large", `The file is too large for MCP (maximum ${MCP_MAX_FILE_BYTES / 1024 / 1024} MB decoded).`);
            return content.uploadTo(k, company_id, target, { name: filename, mime: mime?.trim() || mimeFromName(filename), body });
          }),
      );
      registerTool(
        "create_upload_url",
        {
          description: `Makes a single-use link (valid ${up.UPLOAD_URL_MINUTES} minutes) for uploading a file without base64: PUT the raw bytes to uploadUrl, e.g. curl -T file "<uploadUrl>" (up to ${MAX_FILE_BYTES / 1024 / 1024} MB; the answer is the file, like upload_file). Same targets, types and rules as upload_file. Needs write access.`,
          inputSchema: { ...company, target: z.string().min(1).max(200).describe('"kit:<slot>" or a task field "task/field" (or its name)'), filename: z.string().min(1).max(200), mime: z.string().max(100).optional().describe("Content type; inferred from the file name when omitted") },
        },
        ({ company_id, target, filename, mime }) => tool(() => up.createUploadUrl(k, company_id, target, filename, mime)),
      );
      registerTool(
        "upload_from_url",
        {
          description: "Has the server download a file from a public https URL and store it like upload_file (same targets, types and rules). Redirects: up to 3, each checked; no private addresses; 10 seconds; size cap. Use it when the file is already online. Needs write access.",
          inputSchema: { ...company, target: z.string().min(1).max(200).describe('"kit:<slot>" or a task field "task/field" (or its name)'), url: z.string().min(1).max(2000), filename: z.string().min(1).max(200).optional().describe("Defaults to the last part of the URL") },
        },
        ({ company_id, target, url, filename }) => tool(() => up.uploadFromUrl(k, company_id, target, url, filename)),
      );
      registerTool(
        "list_files",
        { description: "Files the company uploaded: id, target (\"kit:<slot>\" or \"task/field\"), name, mime, size, createdAt, publicUrl (versioned, permanent) and latestUrl (always the newest file; single-file targets only), both null unless the target is a public image (logos, covers, photos...; anyone with the link can see it). Optionally only one target.", inputSchema: { ...company, target: z.string().max(200).optional().describe('"kit:<slot>" or "task/field"') } },
        ({ company_id, target }) => tool(() => content.listFiles(k, company_id, target)),
      );
      registerTool(
        "delete_file",
        { description: "Deletes a file of the company (kit or task field) by id (see list_files). History and webhook included. Needs write access.", inputSchema: { ...company, file_id: z.uuid() } },
        ({ company_id, file_id }) => tool(async () => (await content.deleteFile(k, company_id, file_id), { deleted: file_id })),
      );
      registerTool(
        "run_task_ai",
        { description: "Starts the Iapuru AI for a task: it drafts the task's text fields (or explains what to do when it has none). Returns a job id; poll get_job, then apply_job to save the drafts. Paid plans only; costs money, so run it once per task and wait for the result.", inputSchema: { ...company, task: z.string().describe("Task id or name") } },
        ({ company_id, task }) => tool(() => ai.startTaskAi(k, opts.deps(), company_id, task)),
      );
      registerTool("get_job", { description: "Status of an AI job (queued, running, succeeded, failed...) and, once it has succeeded, its output.", inputSchema: { job_id: z.uuid() } }, ({ job_id }) => tool(() => ai.getJob(k, job_id)));
      registerTool(
        "apply_job",
        { description: "Saves the texts suggested by a succeeded task draft job into the task's fields (history included). Optionally only some fields. Needs write access.", inputSchema: { job_id: z.uuid(), fields: z.array(z.string()).optional().describe("Field ids or names to apply; default all") } },
        ({ job_id, fields }) => tool(() => ai.applyJob(k, job_id, { fields })),
      );
      registerTool(
        "get_prompt",
        { description: "A ready-made prompt (Spanish) for this task, with the company's context and saved data, to paste into any AI assistant. Free: it does not use the Iapuru AI.", inputSchema: { ...company, task: z.string().describe("Task id or name") } },
        ({ company_id, task }) => tool(() => ai.getPrompt(k, company_id, task)),
      );
      registerTool("list_versions", { description: "Saved versions of the company's guide (name, kind, date, who), newest first.", inputSchema: company }, ({ company_id }) => tool(() => ver.versionsOf(k, company_id)));
      registerTool(
        "create_version",
        { description: "Saves a named version of everything the company wrote in the guide (to compare or restore later). Needs write access.", inputSchema: { ...company, name: z.string().trim().min(1).max(120) } },
        ({ company_id, name }) => tool(() => ver.saveVersion(k, company_id, { name })),
      );
      registerTool(
        "compare_versions",
        { description: "What differs between a version and another one (or the current state when `to` is omitted), by section, task and field.", inputSchema: { ...company, from_version_id: z.uuid(), to: z.string().max(40).optional().describe("A version id, or current (default)") } },
        ({ company_id, from_version_id, to }) => tool(() => ver.compare(k, company_id, from_version_id, to)),
      );
      registerTool(
        "what_changed",
        { description: "The changes made to the company's guide since a date (who, what, old and new value), newest first.", inputSchema: { ...company, since: z.iso.datetime({ offset: true }).describe("ISO date and time"), limit: z.number().int().min(1).max(100).optional() } },
        ({ company_id, since, limit }) => tool(() => ver.changesSince(k, company_id, since, limit)),
      );
      registerTool(
        "check_domain",
        { description: "Checks with the public registry (RDAP) whether a domain looks free, is registered or could not be checked. Never says \"available\": only buying confirms it, so compare the renewal price and the minimum term. Name: lowercase, one name plus extension, like mybusiness.com.", inputSchema: { name: z.string().max(253) } },
        ({ name }) =>
          tool(async () => {
            assertDomainRate(k.id);
            return checkDomain(name);
          }),
      );
      registerTool("list_decisions", { description: "The company's decisions log: what the business decided and why, newest first.", inputSchema: company }, ({ company_id }) => tool(() => dec.listFor(k, company_id)));
      registerTool(
        "add_decision",
        { description: "Records a decision and why (domain chosen, name, networks...). status: decided (default), proposed or rejected. Needs write access.", inputSchema: { ...company, title: z.string().trim().min(1).max(200), body: z.string().max(5000).optional(), status: dec.Status.optional() } },
        ({ company_id, title, body, status }) => tool(() => dec.addFor(k, company_id, dec.DecisionBody.parse({ title, body, status }))),
      );
      registerTool(
        "update_decision",
        { description: "Edits a decision: title, body and/or status (for example rejected). Needs write access.", inputSchema: { ...company, decision_id: z.uuid(), title: z.string().trim().min(1).max(200).optional(), body: z.string().max(5000).optional(), status: dec.Status.optional() } },
        ({ company_id, decision_id, title, body, status }) => tool(() => dec.updateFor(k, company_id, decision_id, dec.DecisionPatch.parse({ title, body, status }))),
      );
      registerTool("get_usage", { description: "Requests made with this key today and this month, and the plan's daily limit." }, () => tool(() => svc.getUsage(k)));

      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.raw.on("close", () => void transport.close());
      await server.connect(transport);
      res.hijack();
      await transport.handleRequest(req.raw, res.raw, req.body);
    });
    // Stateless: no server-initiated stream and no session to close.
    const noStream = async () => {
      throw new AppError(405, "method_not_allowed", "Este servidor MCP solo acepta POST");
    };
    mcp.get("/mcp", { schema: { hide: true } }, noStream);
    mcp.delete("/mcp", { schema: { hide: true } }, noStream);
  });
};
