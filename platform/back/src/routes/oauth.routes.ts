// OAuth 2.1 authorization server for the MCP connector, so claude.ai and ChatGPT can connect with one URL:
// discovery documents (RFC 9728, RFC 8414), dynamic client registration (RFC 7591), authorization code + PKCE S256,
// and refresh tokens. Access tokens are rows of dsm_api_keys (dsk_live_..., read or read+write, 1 hour), so requireApiKey is unchanged.
// A connection is per person: it reaches every company the person is a member of (new ones included).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { requireRole } from "../auth/guards.js";
import { hashKey, newApiKey } from "../billing/api-keys.js";
import { entitlementsOf } from "../billing/plans.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { apiKeys, oauthClients, oauthCodes, oauthConnections } from "../db/schema.js";
import { badRequest, notFound, planLimit } from "../errors.js";
import { idParams } from "./shared.js";

const CODE_TTL_MS = 5 * 60_000;
const ACCESS_TTL_MS = 60 * 60_000;
const REFRESH_TTL_MS = 90 * 24 * 3600_000;

/** The public origin: PUBLIC_URL, or (local runs) the request's own. It is the issuer, so it has no trailing slash. */
export const baseUrl = (req: FastifyRequest) => (config.PUBLIC_URL ?? `${req.protocol}://${req.host}`).replace(/\/+$/, "");
export const mcpMetadataUrl = (req: FastifyRequest) => `${baseUrl(req)}/.well-known/oauth-protected-resource/api/mcp`;

const secret = () => randomBytes(32).toString("base64url");
const pkceOk = (verifier: string, challenge: string) => {
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
};
const redirectOk = (u: string) => {
  try {
    const x = new URL(u);
    return !x.hash && (x.protocol === "https:" || (x.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(x.hostname)));
  } catch {
    return false;
  }
};

/** OAuth-style error body (RFC 6749 5.2), not the portal's {error: {code, message}}. */
const oauthError = (reply: FastifyReply, error: string, description: string, status = 400) =>
  reply.code(status).header("cache-control", "no-store").send({ error, error_description: description });

/** Discovery documents. Registered at the root and under /api, because nginx forwards both. */
export const wellKnownRoutes: FastifyPluginAsync = async (app) => {
  const resource = (req: FastifyRequest) => ({
    resource: `${baseUrl(req)}/api/mcp`,
    authorization_servers: [baseUrl(req)],
    bearer_methods_supported: ["header"],
    scopes_supported: ["read", "write"],
    resource_name: "Data-Shuffle",
  });
  const server = (req: FastifyRequest) => ({
    issuer: baseUrl(req),
    authorization_endpoint: `${baseUrl(req)}/api/oauth/authorize`,
    token_endpoint: `${baseUrl(req)}/api/oauth/token`,
    registration_endpoint: `${baseUrl(req)}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["read", "write"],
  });
  for (const [name, doc] of [["oauth-protected-resource", resource], ["oauth-authorization-server", server]] as const) {
    app.get(`/.well-known/${name}`, { schema: { hide: true } }, async (req) => doc(req));
    app.get(`/.well-known/${name}/*`, { schema: { hide: true } }, async (req) => doc(req));
  }
};

const limit = (max: number) => ({ rateLimit: { max, timeWindow: "1 minute" } });
const authorizeQuery = z.object({
  client_id: z.string().max(80),
  redirect_uri: z.string().max(2000),
  response_type: z.string(),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
  code_challenge_method: z.string(),
  state: z.string().max(2000).optional(),
  scope: z.string().optional(),
});

async function findClient(clientId: string, redirectUri: string) {
  if (!z.uuid().safeParse(clientId).success) throw badRequest("Invalid client_id", "invalid_client");
  const [c] = await getDb().select().from(oauthClients).where(eq(oauthClients.id, clientId));
  if (!c) throw badRequest("Invalid client_id", "invalid_client");
  if (!c.redirectUris.includes(redirectUri)) throw badRequest("redirect_uri does not match the registered one", "invalid_redirect_uri");
  return c;
}

export const oauthRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  // Token requests arrive form-encoded (the spec) or as JSON.
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) =>
    done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );
  await app.register(wellKnownRoutes);
  const member = { onRequest: requireRole("member", "platform_admin") };

  app.post("/oauth/register", { config: limit(20), schema: { hide: true } }, async (req, reply) => {
    const body = z.object({ client_name: z.string().trim().max(100).optional(), redirect_uris: z.array(z.string().max(2000)).min(1).max(10) }).safeParse(req.body);
    if (!body.success || !body.data.redirect_uris.every(redirectOk)) {
      return reply.code(400).send({ error: "invalid_redirect_uri", error_description: "redirect_uris must be https URLs (or http://localhost)" });
    }
    const [c] = await getDb()
      .insert(oauthClients)
      .values({ name: body.data.client_name || "Asistente de IA", redirectUris: body.data.redirect_uris })
      .returning();
    return reply.code(201).send({
      client_id: c!.id,
      client_name: c!.name,
      redirect_uris: c!.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      client_id_issued_at: Math.floor(c!.createdAt.getTime() / 1000),
    });
  });

  // The browser lands here; the portal's /conectar page does the login and the consent.
  app.get("/oauth/authorize", { config: limit(60), schema: { hide: true } }, async (req, reply) => {
    const q = authorizeQuery.safeParse(req.query);
    if (!q.success) throw badRequest("Incomplete or invalid authorization request", "invalid_request");
    const c = await findClient(q.data.client_id, q.data.redirect_uri);
    if (q.data.response_type !== "code" || q.data.code_challenge_method !== "S256") throw badRequest("Only response_type=code with PKCE S256 is supported", "invalid_request");
    const p = new URLSearchParams({ client_id: c.id, redirect_uri: q.data.redirect_uri, code_challenge: q.data.code_challenge, app: c.name });
    if (q.data.state !== undefined) p.set("state", q.data.state);
    return reply.redirect(`${baseUrl(req)}/conectar?${p}`, 302);
  });

  app.post(
    "/oauth/authorize/approve",
    {
      ...member,
      schema: {
        body: z.object({
          client_id: z.string(),
          redirect_uri: z.string(),
          code_challenge: authorizeQuery.shape.code_challenge,
          state: z.string().max(2000).optional(),
          write: z.boolean().default(false), // read-only unless the person allows changes
        }),
      },
    },
    async (req) => {
      const b = req.body;
      const c = await findClient(b.client_id, b.redirect_uri);
      const ent = await entitlementsOf(req.auth);
      if (!ent.unlimited && !ent.limits.mcp) throw planLimit(`Tu plan ${ent.planName} no incluye el servidor MCP. Cambia de plan para conectar tu asistente.`);
      const code = secret();
      await getDb().insert(oauthCodes).values({
        codeHash: hashKey(code),
        clientId: c.id,
        userId: req.auth.id,
        redirectUri: b.redirect_uri,
        codeChallenge: b.code_challenge,
        write: b.write,
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      });
      const url = new URL(b.redirect_uri);
      url.searchParams.set("code", code);
      if (b.state !== undefined) url.searchParams.set("state", b.state);
      return { redirectUrl: url.toString(), appName: c.name };
    },
  );

  /** A fresh access key for a connection (read, or read+write); the previous one (if any) stops working. */
  async function issue(userId: string, write: boolean, appName: string, previousKeyId: string | null) {
    const db = getDb();
    if (previousKeyId) await db.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, previousKeyId));
    const k = newApiKey();
    const [row] = await db
      .insert(apiKeys)
      .values({ userId, name: `${appName} (conector)`, prefix: k.prefix, keyHash: k.hash, scopes: write ? ["read", "write"] : ["read"], createdBy: userId, expiresAt: new Date(Date.now() + ACCESS_TTL_MS) })
      .returning({ id: apiKeys.id });
    return { keyId: row!.id, access: k.secret };
  }
  const tokens = (access: string, refresh: string, write: boolean) => ({ access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_MS / 1000, refresh_token: refresh, scope: write ? "read write" : "read" });

  app.post("/oauth/token", { config: limit(60), schema: { hide: true } }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const b = z.record(z.string(), z.unknown()).safeParse(req.body ?? {}).data ?? {};
    const str = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
    const db = getDb();
    if (str("grant_type") === "authorization_code") {
      // Deleting first makes the code single-use even for two parallel requests.
      const [code] = await db.delete(oauthCodes).where(eq(oauthCodes.codeHash, hashKey(str("code")))).returning();
      if (!code || code.expiresAt <= new Date() || code.clientId !== str("client_id") || code.redirectUri !== str("redirect_uri") || !str("code_verifier") || !pkceOk(str("code_verifier"), code.codeChallenge)) {
        return oauthError(reply, "invalid_grant", "Invalid, expired or already used code");
      }
      const [client] = await db.select({ name: oauthClients.name }).from(oauthClients).where(eq(oauthClients.id, code.clientId));
      const { keyId, access } = await issue(code.userId, code.write, client?.name ?? "Asistente de IA", null);
      const refresh = secret();
      await db.insert(oauthConnections).values({
        clientId: code.clientId,
        userId: code.userId,
        refreshHash: hashKey(refresh),
        apiKeyId: keyId,
        write: code.write,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      });
      return tokens(access, refresh, code.write);
    }
    if (str("grant_type") === "refresh_token") {
      const next = secret();
      // Rotation: the old refresh token stops matching the moment this update runs.
      const [conn] = await db
        .update(oauthConnections)
        .set({ refreshHash: hashKey(next), expiresAt: new Date(Date.now() + REFRESH_TTL_MS), lastUsedAt: new Date() })
        .where(and(eq(oauthConnections.refreshHash, hashKey(str("refresh_token"))), isNull(oauthConnections.revokedAt), gt(oauthConnections.expiresAt, new Date())))
        .returning();
      if (!conn || (str("client_id") && conn.clientId !== str("client_id"))) return oauthError(reply, "invalid_grant", "Invalid, expired or revoked refresh token");
      const [client] = await db.select({ name: oauthClients.name }).from(oauthClients).where(eq(oauthClients.id, conn.clientId));
      const { keyId, access } = await issue(conn.userId, conn.write, client?.name ?? "Asistente de IA", conn.apiKeyId);
      await db.update(oauthConnections).set({ apiKeyId: keyId }).where(eq(oauthConnections.id, conn.id));
      return tokens(access, next, conn.write);
    }
    return oauthError(reply, "unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
  });

  // "Apps conectadas" on the API y MCP page.
  app.get("/oauth/connections", member, async (req) => {
    const rows = await getDb()
      .select({ id: oauthConnections.id, name: oauthClients.name, write: oauthConnections.write, createdAt: oauthConnections.createdAt, lastUsedAt: oauthConnections.lastUsedAt })
      .from(oauthConnections)
      .innerJoin(oauthClients, eq(oauthClients.id, oauthConnections.clientId))
      .where(and(eq(oauthConnections.userId, req.auth.id), isNull(oauthConnections.revokedAt)))
      .orderBy(desc(oauthConnections.createdAt));
    return rows.map(({ write, ...c }) => ({ ...c, scopes: write ? ["read", "write"] : ["read"] }));
  });

  app.delete("/oauth/connections/:id", { ...member, schema: { params: idParams } }, async (req, reply) => {
    const db = getDb();
    const [conn] = await db
      .update(oauthConnections)
      .set({ revokedAt: new Date() })
      .where(and(eq(oauthConnections.id, req.params.id), eq(oauthConnections.userId, req.auth.id), isNull(oauthConnections.revokedAt)))
      .returning({ apiKeyId: oauthConnections.apiKeyId });
    if (!conn) throw notFound("Conexión");
    if (conn.apiKeyId) await db.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, conn.apiKeyId));
    return reply.code(204).send();
  });
};

