import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/client.js";
import { connections, tenants, users } from "../db/schema.js";

export const idParams = z.object({ id: z.uuid() });
export const tenantQuery = z.object({ tenantId: z.uuid().optional() });

export const publicUser = (u: typeof users.$inferSelect) => ({
  id: u.id,
  tenantId: u.tenantId,
  email: u.email,
  role: u.role,
  createdAt: u.createdAt,
});

/** Tenants as the portal reads them, with the Metricool connection state (never the tokens). */
export async function tenantsWithConnections(rows: (typeof tenants.$inferSelect)[]) {
  if (!rows.length) return [];
  const conns = await getDb()
    .select({ tenantId: connections.tenantId, provider: connections.provider, scope: connections.scope, expiresAt: connections.expiresAt })
    .from(connections)
    .where(
      inArray(
        connections.tenantId,
        rows.map((t) => t.id),
      ),
    );
  return rows.map((t) => ({
    ...t,
    connections: conns.filter((c) => c.tenantId === t.id).map(({ provider, scope, expiresAt }) => ({ provider, scope, expiresAt })),
  }));
}

export async function tenantById(id: string) {
  const rows = await getDb().select().from(tenants).where(eq(tenants.id, id));
  return (await tenantsWithConnections(rows))[0];
}
