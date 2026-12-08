import { createHash, randomBytes } from "node:crypto";
import {
  discoverOAuthServerInfo,
  exchangeAuthorization,
  refreshAuthorization,
  registerClient,
  startAuthorization,
  type OAuthServerInfo,
} from "@modelcontextprotocol/sdk/client/auth.js";
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";
import { OAuthClientInformationFullSchema, type OAuthClientInformationFull, type OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { MetricoolOAuth } from "../types.js";
import type { TokenCipher } from "./crypto.js";
import type { ClientInfo, ConnectionStore, Scope } from "./store.js";

export const METRICOOL_MCP_URL = "https://ai.metricool.com/mcp";
// From docs/PLATFORM-PLAN.md, read off Metricool's public OAuth metadata on 2026-12-05.
// TODO(verify): whether createScheduledPost accepts a token holding only mcp:write (no mcp:read).
export const SCOPES: Record<Scope, string> = { read: "mcp:read", write: "mcp:write" };

const STATE_TTL_MS = 10 * 60_000;
const REFRESH_MARGIN_MS = 60_000;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MetricoolOAuthOptions = {
  store: ConnectionStore;
  cipher: TokenCipher;
  serverUrl?: string;
  fetchFn?: FetchLike;
  now?: () => Date;
};

export type MetricoolAuth = MetricoolOAuth & {
  /** A valid access token for the tenant and scope, refreshed first when it is about to expire. */
  accessToken(tenantId: string, scope: Scope): Promise<string>;
};

export function createMetricoolOAuth(opts: MetricoolOAuthOptions): MetricoolAuth {
  const { store, cipher, fetchFn } = opts;
  const serverUrl = opts.serverUrl ?? METRICOOL_MCP_URL;
  const now = opts.now ?? (() => new Date());

  // Discovery (RFC 9728 protected resource, then RFC 8414 server metadata), once per process; retried after a failure.
  let discovered: Promise<OAuthServerInfo> | undefined;
  const discover = () =>
    (discovered ??= discoverOAuthServerInfo(serverUrl, { fetchFn }).then((info) => {
      if (!info.authorizationServerMetadata) throw new Error("Metricool OAuth metadata not found");
      return info;
    })).catch((e) => {
      discovered = undefined;
      throw e;
    });
  const resourceOf = (info: OAuthServerInfo) => (info.resourceMetadata ? new URL(info.resourceMetadata.resource) : undefined);
  const readClient = (enc: string): OAuthClientInformationFull => OAuthClientInformationFullSchema.parse(JSON.parse(cipher.decrypt(enc)));

  async function clientFor(info: OAuthServerInfo, redirectUri: string): Promise<string> {
    const existing = await store.findClient(redirectUri);
    if (existing) return existing;
    // RFC 7591 dynamic registration; one client serves both scopes and every tenant.
    const full = await registerClient(info.authorizationServerUrl, {
      metadata: info.authorizationServerMetadata,
      clientMetadata: {
        client_name: "Data-Shuffle Marketing Platform",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        scope: `${SCOPES.read} ${SCOPES.write}`,
      },
      fetchFn,
    });
    return cipher.encrypt(JSON.stringify(full));
  }

  function checkScope(tokens: OAuthTokens, scope: Scope) {
    // A read connection must never hold write rights, whatever the server granted. A missing scope counts as
    // what was requested only for read; a write connection needs mcp:write stated in the answer.
    const granted = tokens.scope?.split(" ") ?? [];
    if (scope === "read" && granted.includes(SCOPES.write)) throw new Error("Metricool granted mcp:write to a read connection");
    if (scope === "write" && !granted.includes(SCOPES.write)) throw new Error("Metricool did not grant mcp:write to the write connection");
  }

  const tokenFields = (tokens: OAuthTokens, previousRefresh: string | null) => ({
    tokenEnc: cipher.encrypt(tokens.access_token),
    refreshEnc: tokens.refresh_token ? cipher.encrypt(tokens.refresh_token) : previousRefresh,
    expiresAt: tokens.expires_in ? new Date(now().getTime() + tokens.expires_in * 1000) : null,
  });

  return {
    async start(tenantId, scope, redirectUri) {
      if (!UUID.test(tenantId)) throw new Error("bad tenant id");
      const info = await discover();
      const clientEnc = await clientFor(info, redirectUri);
      // The state names its tenant and scope; only its hash is kept, and finish() checks it once.
      const state = `${tenantId}.${scope}.${randomBytes(32).toString("base64url")}`;
      const { authorizationUrl, codeVerifier } = await startAuthorization(info.authorizationServerUrl, {
        metadata: info.authorizationServerMetadata,
        clientInformation: readClient(clientEnc),
        redirectUrl: redirectUri,
        scope: SCOPES[scope],
        state,
        resource: resourceOf(info),
      });
      const row = await store.get(tenantId, scope);
      const clientInfo: ClientInfo = {
        ...row?.clientInfo,
        clientEnc,
        redirectUri,
        pending: { stateHash: sha256(state), verifierEnc: cipher.encrypt(codeVerifier), expiresAt: new Date(now().getTime() + STATE_TTL_MS).toISOString() },
      };
      await store.save(tenantId, scope, { clientInfo });
      return { authorizeUrl: authorizationUrl.toString() };
    },

    async finish({ code, state }, redirectUri) {
      const [tenantId, scope] = state.split(".");
      if (!tenantId || !UUID.test(tenantId) || (scope !== "read" && scope !== "write")) throw new Error("invalid OAuth state");
      const row = await store.get(tenantId, scope);
      const pending = row?.clientInfo?.pending;
      // Comparing hashes of a 256-bit random value: a plain comparison leaks nothing useful.
      if (!row?.clientInfo?.clientEnc || !pending || pending.stateHash !== sha256(state))
        throw new Error("invalid OAuth state");
      if (new Date(pending.expiresAt) < now()) throw new Error("OAuth state expired");
      if (row.clientInfo.redirectUri !== redirectUri) throw new Error("redirect URI changed during the OAuth flow");
      // Single use: the pending state is gone before the code is exchanged.
      await store.save(tenantId, scope, { clientInfo: { ...row.clientInfo, pending: undefined } });

      const info = await discover();
      const tokens = await exchangeAuthorization(info.authorizationServerUrl, {
        metadata: info.authorizationServerMetadata,
        clientInformation: readClient(row.clientInfo.clientEnc),
        authorizationCode: code,
        codeVerifier: cipher.decrypt(pending.verifierEnc),
        redirectUri,
        resource: resourceOf(info),
        fetchFn,
      });
      checkScope(tokens, scope);
      await store.save(tenantId, scope, tokenFields(tokens, null));
      return { tenantId, scope };
    },

    async accessToken(tenantId, scope) {
      const row = await store.get(tenantId, scope);
      if (!row?.tokenEnc) throw new Error(`Metricool is not connected (${scope}) for this tenant`);
      if (!row.expiresAt || row.expiresAt.getTime() - now().getTime() > REFRESH_MARGIN_MS) return cipher.decrypt(row.tokenEnc);
      if (!row.refreshEnc || !row.clientInfo?.clientEnc) throw new Error(`Metricool ${scope} token expired; connect again`);
      // shortcut: no lock, so two workers refreshing at once may race if Metricool rotates refresh tokens; add a row lock if that shows up.
      const info = await discover();
      const tokens = await refreshAuthorization(info.authorizationServerUrl, {
        metadata: info.authorizationServerMetadata,
        clientInformation: readClient(row.clientInfo.clientEnc),
        refreshToken: cipher.decrypt(row.refreshEnc),
        resource: resourceOf(info),
        fetchFn,
      });
      checkScope(tokens, scope);
      await store.save(tenantId, scope, tokenFields(tokens, row.refreshEnc));
      return tokens.access_token;
    },
  };
}
