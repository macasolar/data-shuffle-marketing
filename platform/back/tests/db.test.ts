// Runs only against the dev database (PGDATABASEDEV / PGUSERDEV / PGPASSWORDDEV); skipped otherwise.
import { afterAll, describe, expect, test } from "vitest";
import { config, hasDevDb } from "../src/config.js";

describe.skipIf(!hasDevDb())("dev database", () => {
  afterAll(async () => {
    const { getPool } = await import("../src/db/client.js");
    await getPool().end();
  });

  test("uses the dev target and applies the migrations idempotently", async () => {
    expect(config.DSM_DB_TARGET).toBe("dev");
    const { getPool } = await import("../src/db/client.js");
    const { runMigrations } = await import("../src/db/migrations.js");
    await runMigrations(getPool(), () => {});
    await runMigrations(getPool(), () => {});
    const { rows } = await getPool().query<{ n: number }>("select count(*)::int as n from information_schema.tables where table_name like 'dsm\\_%'");
    expect(rows[0]!.n).toBeGreaterThanOrEqual(17);
  });

  test("the store never mixes tenants when resolving clicks", async () => {
    const { getDb } = await import("../src/db/client.js");
    const { createPgStore } = await import("../src/engine/pg-store.js");
    const { tenants, artifacts } = await import("../src/db/schema.js");
    const { eq, inArray } = await import("drizzle-orm");
    const db = getDb();
    const store = createPgStore(db);
    const tag = `prueba-${Date.now()}`;
    const [a, b] = await db.insert(tenants).values([{ slug: `${tag}-a`, name: "A" }, { slug: `${tag}-b`, name: "B" }]).returning();
    try {
      const art = await store.insertArtifact({ tenantId: a!.id, jobId: null, stepId: "s", kind: "social_post", network: "linkedin", itemIndex: 0, content: {} });
      await store.updateArtifact(art.id, { externalId: "same-id" });
      await store.setClicks(b!.id, "same-id", 99);
      const [row] = await db.select().from(artifacts).where(eq(artifacts.id, art.id));
      expect(row!.clicks).toBeNull();
    } finally {
      await db.delete(artifacts).where(inArray(artifacts.tenantId, [a!.id, b!.id]));
      await db.delete(tenants).where(inArray(tenants.id, [a!.id, b!.id]));
    }
  });
});
