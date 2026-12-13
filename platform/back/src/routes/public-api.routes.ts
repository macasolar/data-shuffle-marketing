// Public read-only API (/api/v1, documented by OpenAPI) and the MCP server (/api/mcp), both with API keys.
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { jsonSchemaTransform } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { rateKey, requireApiKey } from "../api/auth.js";
import * as svc from "../api/service.js";
import { AppError } from "../errors.js";
import { englishError, englishErrors } from "../api/english.js";
import { mcpMetadataUrl } from "./oauth.routes.js";
import { idParams } from "./shared.js";

const rateLimit = { rateLimit: { max: Number(process.env.API_RATE_LIMIT ?? 60), timeWindow: "1 minute", keyGenerator: rateKey } };
const security = [{ bearer: [] }];
const companyParams = idParams;
const taskParams = idParams.extend({ taskId: z.string().min(1).max(80) });

// The docs in English (the default) and Spanish: each route's summary, keyed by an id.
const INFO = {
  en: "Read-only API for your companies' online presence. Authenticate with an API key or an OAuth token: `Authorization: Bearer dsk_live_...`. Create keys in the portal, under \"API y MCP\". Errors come as `{ error: { code, message } }`, in English.",
  es: "API de solo lectura de la presencia en línea de tus empresas. Autenticación con una clave de API o un token OAuth: `Authorization: Bearer dsk_live_...`. Las claves se crean en el portal, en \"API y MCP\".",
};
const DOCS = {
  companies: { en: "Companies the key can reach", es: "Empresas a las que da acceso la clave" },
  profile: { en: "A company's profile", es: "Perfil de una empresa" },
  facts: { en: "Saved business facts: context and each task's values", es: "Datos guardados del negocio: contexto y valores de cada tarea" },
  plan: { en: "Latest online presence plan (or null)", es: "Último plan de presencia (o null)" },
  tasks: { en: "Catalogue tasks with the company's progress", es: "Tareas del catálogo con el avance de la empresa" },
  task: { en: "One task with its steps and saved values", es: "Una tarea con sus pasos y lo guardado" },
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

export const publicApiRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  await app.register(swagger, {
    openapi: {
      info: { title: "Data-Shuffle API", version: "1.0.0", description: INFO.en },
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
    const base = { config: rateLimit };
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
      { ...base, schema: { ...tag(DOCS.tasks.en), params: companyParams, querystring: z.object({ status: svc.Status.optional() }), response: { 200: z.array(svc.TaskSummary) } } },
      (req) => svc.listTasks(req.key, req.params.id, req.query.status),
    );
    v1.get(
      "/v1/companies/:id/tasks/:taskId",
      { ...base, schema: { ...tag(DOCS.task.en), params: taskParams, response: { 200: svc.TaskDetail } } },
      (req) => svc.getTask(req.key, req.params.id, req.params.taskId),
    );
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

    mcp.post("/mcp", { config: rateLimit, schema: { hide: true } }, async (req, res) => {
      const k = req.key;
      const server = new McpServer({ name: "data-shuffle", version: "1.0.0" });
      const company = { company_id: z.uuid().describe("Company id (see list_companies)") };
      server.registerTool("list_companies", { description: "Lists the companies this key or connection can reach." }, () => tool(() => svc.companiesOfKey(k)));
      server.registerTool(
        "get_business_facts",
        { description: "The business facts saved by the company (name, address, hours, descriptions, social profiles, etc.) and its free-text context. Use them as the source of truth when writing about the business.", inputSchema: company },
        ({ company_id }) => tool(() => svc.getBusinessFacts(k, company_id)),
      );
      server.registerTool("get_plan", { description: "The company's latest online presence plan, or null if it has none.", inputSchema: company }, ({ company_id }) => tool(() => svc.getPlan(k, company_id)));
      server.registerTool(
        "list_tasks",
        { description: "Tasks of the online presence guide with their status for the company.", inputSchema: { ...company, status: svc.Status.optional().describe("pending, done or na") } },
        ({ company_id, status }) => tool(() => svc.listTasks(k, company_id, status)),
      );
      server.registerTool(
        "get_task",
        { description: "One task with its steps and what the company saved in it.", inputSchema: { ...company, task_id: z.string().describe("Task id (see list_tasks)") } },
        ({ company_id, task_id }) => tool(() => svc.getTask(k, company_id, task_id)),
      );
      server.registerTool("get_usage", { description: "Requests made with this key today and this month, and the plan's daily limit." }, () => tool(() => svc.getUsage(k)));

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
