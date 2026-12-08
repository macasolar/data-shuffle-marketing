import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../db/client.js";
import { connections } from "../../db/schema.js";

export type Scope = "read" | "write";

/** What dsm_connections.client_info holds for Metricool. Every secret in it is encrypted. */
export type ClientInfo = {
  /** The dynamically registered OAuth client (OAuthClientInformationFull as JSON), encrypted. */
  clientEnc?: string;
  /** Redirect URI it was registered with: a new URI means a new registration. */
  redirectUri?: string;
  /** An authorization in progress: sha256 of the state, the PKCE verifier (encrypted), and when it expires. */
  pending?: { stateHash: string; verifierEnc: string; expiresAt: string };
};

export type ConnectionRow = { tokenEnc: string | null; refreshEnc: string | null; expiresAt: Date | null; clientInfo: ClientInfo | null };

export interface ConnectionStore {
  get(tenantId: string, scope: Scope): Promise<ConnectionRow | undefined>;
  /** Upsert of the (tenant, metricool, scope) row; only the fields given change. */
  save(tenantId: string, scope: Scope, patch: Partial<ConnectionRow>): Promise<void>;
  /** Any client already registered for this redirect URI (one registration serves every tenant). */
  findClient(redirectUri: string): Promise<string | undefined>;
}

const PROVIDER = "metricool";

export function pgConnectionStore(db: Db): ConnectionStore {
  return {
    async get(tenantId, scope) {
      const [row] = await db
        .select({ tokenEnc: connections.tokenEnc, refreshEnc: connections.refreshEnc, expiresAt: connections.expiresAt, clientInfo: connections.clientInfo })
        .from(connections)
        .where(and(eq(connections.tenantId, tenantId), eq(connections.provider, PROVIDER), eq(connections.scope, scope)));
      return row && { ...row, clientInfo: (row.clientInfo as ClientInfo | null) ?? null };
    },
    async save(tenantId, scope, patch) {
      await db
        .insert(connections)
        .values({ tenantId, provider: PROVIDER, scope, ...patch })
        .onConflictDoUpdate({ target: [connections.tenantId, connections.provider, connections.scope], set: patch });
    },
    async findClient(redirectUri) {
      const [row] = await db
        .select({ clientInfo: connections.clientInfo })
        .from(connections)
        .where(and(eq(connections.provider, PROVIDER), sql`${connections.clientInfo}->>'redirectUri' = ${redirectUri}`, sql`${connections.clientInfo} ? 'clientEnc'`))
        .limit(1);
      return (row?.clientInfo as ClientInfo | undefined)?.clientEnc;
    },
  };
}
