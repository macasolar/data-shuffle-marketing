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
import { mcpMetadataUrl } from "./oauth.routes.js";
import { idParams } from "./shared.js";

const rateLimit = { rateLimit: { max: Number(process.env.API_RATE_LIMIT ?? 60), timeWindow: "1 minute", keyGenerator: rateKey } };
const security = [{ bearer: [] }];
const companyParams = idParams;
const taskParams = idParams.extend({ taskId: z.string().min(1).max(80) });

export const publicApiRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  await app.register(swagger, {
    openapi: {
      info: { title: "Data-Shuffle API", version: "1.0.0", description: "API de solo lectura de la presencia en línea de tus empresas. Autenticación con una clave de API (Bearer dsk_live_...)." },
      components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
    },
    transform: jsonSchemaTransform,
  });
  // indexPrefix: this plugin sits under the /api prefix, and the page links its assets by absolute path.
  await app.register(swaggerUi, { routePrefix: "/v1/docs", indexPrefix: "/api", uiConfig: { url: "/api/v1/openapi.json" }, staticCSP: true });
  app.get("/v1/openapi.json", { schema: { hide: true } }, async () => app.swagger());

  // Everything below needs a key; the docs above do not.
  const v1Routes: FastifyPluginAsyncZod = async (v1) => {
    v1.addHook("onRequest", requireApiKey("api"));
    const base = { config: rateLimit };
    const tag = (summary: string) => ({ tags: ["v1"], summary, security });

    v1.get("/v1/companies", { ...base, schema: { ...tag("Empresas a las que da acceso la clave"), response: { 200: z.array(svc.Company) } } }, (req) => svc.companiesOfKey(req.key));
    v1.get(
      "/v1/companies/:id",
      { ...base, schema: { ...tag("Perfil de una empresa"), params: companyParams, response: { 200: svc.Company.extend({ profile: z.record(z.string(), z.string()) }) } } },
      (req) => svc.getProfile(req.key, req.params.id),
    );
    v1.get(
      "/v1/companies/:id/facts",
      { ...base, schema: { ...tag("Datos guardados del negocio: contexto y valores de cada tarea"), params: companyParams, response: { 200: svc.BusinessFacts } } },
      (req) => svc.getBusinessFacts(req.key, req.params.id),
    );
    v1.get("/v1/companies/:id/plan", { ...base, schema: { ...tag("Último plan de presencia (o null)"), params: companyParams, response: { 200: svc.Plan.nullable() } } }, (req) => svc.getPlan(req.key, req.params.id));
    v1.get(
      "/v1/companies/:id/tasks",
      { ...base, schema: { ...tag("Tareas del catálogo con el avance de la empresa"), params: companyParams, querystring: z.object({ status: svc.Status.optional() }), response: { 200: z.array(svc.TaskSummary) } } },
      (req) => svc.listTasks(req.key, req.params.id, req.query.status),
    );
    v1.get(
      "/v1/companies/:id/tasks/:taskId",
      { ...base, schema: { ...tag("Una tarea con sus pasos y lo guardado"), params: taskParams, response: { 200: svc.TaskDetail } } },
      (req) => svc.getTask(req.key, req.params.id, req.params.taskId),
    );
    v1.get("/v1/usage", { ...base, schema: { ...tag("Solicitudes de la clave hoy y este mes"), response: { 200: svc.Usage } } }, (req) => svc.getUsage(req.key));
  };
  await app.register(v1Routes);

  // ---------- MCP: stateless Streamable HTTP, a new server per request ----------
  await app.register(async (mcp) => {
    mcp.addHook("onRequest", requireApiKey("mcp"));
    // Tells an OAuth client (claude.ai, ChatGPT) where to start the sign-in (MCP authorization spec).
    mcp.addHook("onSend", async (req, res) => {
      if (res.statusCode === 401) res.header("www-authenticate", `Bearer resource_metadata="${mcpMetadataUrl(req)}"`);
    });
    const reply = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
    const failed = (e: unknown) => {
      if (!(e instanceof AppError)) throw e;
      return { isError: true, content: [{ type: "text" as const, text: e.message }] };
    };
    const tool = <T>(run: () => Promise<T>) => run().then(reply, failed);

    mcp.post("/mcp", { config: rateLimit, schema: { hide: true } }, async (req, res) => {
      const k = req.key;
      const server = new McpServer({ name: "data-shuffle", version: "1.0.0" });
      const company = { company_id: z.uuid().describe("Id de la empresa (ver list_companies)") };
      server.registerTool("list_companies", { description: "Lista las empresas a las que da acceso la clave." }, () => tool(() => svc.companiesOfKey(k)));
      server.registerTool(
        "get_business_facts",
        { description: "Datos guardados del negocio (nombre, dirección, horarios, descripciones, redes, etc.) y su contexto. Úsalos como fuente de verdad al escribir sobre el negocio.", inputSchema: company },
        ({ company_id }) => tool(() => svc.getBusinessFacts(k, company_id)),
      );
      server.registerTool("get_plan", { description: "Plan de presencia en línea más reciente de la empresa, o null si no tiene.", inputSchema: company }, ({ company_id }) => tool(() => svc.getPlan(k, company_id)));
      server.registerTool(
        "list_tasks",
        { description: "Tareas de la guía de presencia en línea con su estado en la empresa.", inputSchema: { ...company, status: svc.Status.optional().describe("pending, done o na") } },
        ({ company_id, status }) => tool(() => svc.listTasks(k, company_id, status)),
      );
      server.registerTool(
        "get_task",
        { description: "Una tarea con sus pasos y lo que la empresa guardó en ella.", inputSchema: { ...company, task_id: z.string().describe("Id de la tarea (ver list_tasks)") } },
        ({ company_id, task_id }) => tool(() => svc.getTask(k, company_id, task_id)),
      );
      server.registerTool("get_usage", { description: "Solicitudes de esta clave hoy y este mes, y el límite diario del plan." }, () => tool(() => svc.getUsage(k)));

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
