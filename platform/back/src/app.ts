import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyError } from "fastify";
import { hasZodFastifySchemaValidationErrors, serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { config, need } from "./config.js";
import { stubMetricoolOAuth } from "./connectors/stubs.js";
import type { MetricoolOAuth } from "./connectors/types.js";
import { EngineError } from "./engine/engine.js";
import type { Deps } from "./engine/types.js";
import { AppError } from "./errors.js";
import { authRoutes } from "./routes/auth.routes.js";
import { jobRoutes } from "./routes/jobs.routes.js";
import { kbRoutes } from "./routes/kb.routes.js";
import { checklistRoutes } from "./routes/checklist.routes.js";
import { billingRoutes } from "./routes/billing.routes.js";
import { signInRoutes } from "./routes/sign-in.routes.js";
import { companyRoutes } from "./routes/companies.routes.js";
import { companyApiRoutes } from "./routes/company-api.routes.js";
import { leadRoutes } from "./routes/leads.routes.js";
import { publicFileRoutes } from "./routes/public-files.routes.js";
import { oauthRoutes, wellKnownRoutes } from "./routes/oauth.routes.js";
import { publicApiRoutes } from "./routes/public-api.routes.js";
import { uploadLinkRoutes } from "./routes/upload-links.routes.js";
import { opsRoutes } from "./routes/ops.routes.js";
import { tenantRoutes } from "./routes/tenants.routes.js";
import { configureWebhooks } from "./webhooks/webhooks.js";
import { workflowRoutes } from "./routes/workflows.routes.js";

export type QueueStat = { name: string; queued: number; active: number };

export type AppOptions = {
  /** Engine dependencies, built on first use so a unit test never opens a connection. */
  deps: () => Deps;
  oauth?: MetricoolOAuth;
  queueStats?: () => Promise<QueueStat[]>;
  jwtSecret?: string;
};

const ENGINE_STATUS = { not_found: 404, bad_request: 400, conflict: 409, unprocessable: 422, forbidden: 403 } as const;

export async function buildApp(opts: AppOptions) {
  const env = process.env.NODE_ENV;
  const app = Fastify({
    logger: env === "test" ? false : env === "production" ? true : { transport: { target: "pino-pretty" } },
    trustProxy: config.TRUST_PROXY === "1",
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Every error leaves as {error: {code, message}}. Unexpected ones are logged, never shown (they can contain SQL).
  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      const issue = err.validation[0];
      const where = issue?.instancePath ? `${issue.instancePath.slice(1)}: ` : "";
      return reply.code(400).send({ error: { code: "validation", message: `Datos inválidos: ${where}${issue?.message ?? ""}` } });
    }
    if (err instanceof AppError) return reply.code(err.statusCode).send({ error: { code: err.code, message: err.message } });
    if (err instanceof EngineError) {
      return reply.code(ENGINE_STATUS[err.code]).send({ error: { code: err.code, message: err.message, ...(err.problems ? { problems: err.problems } : {}) } });
    }
    const status = err.statusCode ?? 500;
    if (status === 429) return reply.code(429).send({ error: { code: "rate_limited", message: "Demasiados intentos. Espere un minuto." } });
    if (status < 500) return reply.code(status).send({ error: { code: err.code ?? "bad_request", message: err.message } });
    req.log.error({ err }, "unhandled error");
    return reply.code(500).send({ error: { code: "internal", message: "Error interno del servidor" } });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: "not_found", message: "Ruta no encontrada" } }));

  await app.register(jwt, { secret: opts.jwtSecret ?? need("JWT_SECRET"), sign: { expiresIn: "12h" } });
  // Same origin behind nginx; CORS only matters for a dev portal on another port.
  await app.register(cors, { origin: env === "production" ? false : true });
  await app.register(rateLimit, { global: false });

  configureWebhooks(() => opts.deps().queue);
  const routeOpts = { deps: opts.deps, oauth: opts.oauth ?? stubMetricoolOAuth, queueStats: opts.queueStats ?? (async () => []) };
  await app.register(
    async (api) => {
      for (const r of [authRoutes, signInRoutes, tenantRoutes, workflowRoutes, jobRoutes, opsRoutes, kbRoutes, leadRoutes, checklistRoutes, companyRoutes, companyApiRoutes, billingRoutes, publicApiRoutes, uploadLinkRoutes, oauthRoutes]) {
        await api.register(r, routeOpts);
      }
    },
    { prefix: "/api" },
  );
  // nginx forwards /.well-known/oauth-* here too; clients look for the discovery documents at the origin root.
  await app.register(wellKnownRoutes);
  await app.register(publicFileRoutes);
  return app;
}

export type RouteOptions = { deps: () => Deps; oauth: MetricoolOAuth; queueStats: () => Promise<QueueStat[]> };
