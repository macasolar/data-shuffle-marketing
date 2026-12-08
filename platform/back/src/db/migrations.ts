// Applies drizzle-kit's generated SQL in journal order, idempotently. Not drizzle's own migrator: it
// always runs CREATE SCHEMA, which the shared database user may not be allowed to do.
import { readFileSync } from "node:fs";
import type pg from "pg";

const dir = new URL("../../drizzle/", import.meta.url);
// Any constant works; it only has to be the same for every process running migrations.
const LOCK_ID = 74_617_001;

export async function runMigrations(pool: pg.Pool, log: (msg: string) => void = console.log) {
  const journal = JSON.parse(readFileSync(new URL("meta/_journal.json", dir), "utf8")) as { entries: { tag: string }[] };
  const client = await pool.connect();
  try {
    // API replicas can start together: one applies, the others wait and find nothing left.
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(
      "create table if not exists dsm_migrations (tag text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set((await client.query<{ tag: string }>("select tag from dsm_migrations")).rows.map((r) => r.tag));
    for (const { tag } of journal.entries) {
      if (done.has(tag)) continue;
      const statements = readFileSync(new URL(`${tag}.sql`, dir), "utf8").split("--> statement-breakpoint");
      try {
        await client.query("begin");
        for (const s of statements) if (s.trim()) await client.query(s);
        await client.query("insert into dsm_migrations (tag) values ($1)", [tag]);
        await client.query("commit");
        log(`applied ${tag}`);
      } catch (err) {
        await client.query("rollback");
        throw err;
      }
    }
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {});
    client.release();
  }
}
