// Shared loop for worker.ts and renderer.ts: heartbeats, queue handlers, the sweeper.
import { hostname } from "node:os";
import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { kbProposals, workers } from "../db/schema.js";
import { runStep, sweep } from "./engine.js";
import type { KbEntry } from "../connectors/types.js";
import { deliver } from "../webhooks/webhooks.js";
import { type Deps, type QueueName, type StepTask, type WebhookTask, WEBHOOK_QUEUE } from "./types.js";

const HEARTBEAT_MS = 10_000;
const SWEEP_MS = 30_000;

/** A confirmed proposal as a KB entry: kind and confirmation date travel with it, so a price can go stale. */
export const confirmedEntry = (p: { content: string; source: string; kind: KbEntry["kind"] | null; confirmedAt: string | null }) => ({
  content: p.content,
  source: p.source,
  ...(p.kind ? { kind: p.kind } : {}),
  ...(p.confirmedAt ? { confirmedAt: p.confirmedAt } : {}),
});

/** Writes confirmed proposals to the knowledge base. Only proposals a person confirmed get here. */
export async function kbSync(deps: Deps) {
  const db = getDb();
  const rows = await db
    .select()
    .from(kbProposals)
    .where(and(eq(kbProposals.status, "confirmed"), isNull(kbProposals.kbEntryId)))
    .limit(20);
  for (const p of rows) {
    const { id } = await deps.kb.addConfirmed(p.tenantId, confirmedEntry(p));
    await db.update(kbProposals).set({ kbEntryId: id }).where(eq(kbProposals.id, p.id));
  }
}

export async function startRunner(boss: PgBoss, deps: Deps, queues: Partial<Record<QueueName | typeof WEBHOOK_QUEUE, number>>, opts: { sweep: boolean; onStop?: () => Promise<unknown> }) {
  const id = `${hostname()}-${process.pid}-${randomBytes(3).toString("hex")}`;
  const names = Object.keys(queues) as (QueueName | typeof WEBHOOK_QUEUE)[];
  const db = getDb();
  const beat = () =>
    db
      .insert(workers)
      .values({ id, queues: names, codeVersion: config.CODE_VERSION, lastHeartbeat: new Date() })
      .onConflictDoUpdate({ target: workers.id, set: { lastHeartbeat: new Date() } });
  await beat();
  const timers = [setInterval(() => beat().catch((e) => console.error("heartbeat", e)), HEARTBEAT_MS)];

  for (const name of names) {
    if (name === WEBHOOK_QUEUE) {
      // A throw makes pg-boss retry (3 times, backoff, set when the delivery is queued).
      await boss.work<WebhookTask>(name, { localConcurrency: queues[name] ?? 1, batchSize: 1 }, async (jobs) => {
        for (const j of jobs) await deliver(j.data);
      });
      continue;
    }
    // localConcurrency per queue: llm stays under Gemini's per-minute limit, render runs one or two at a time.
    await boss.work<StepTask>(name, { localConcurrency: queues[name] ?? 1, batchSize: 1 }, async (jobs) => {
      for (const j of jobs) await runStep(deps, j.data, id);
    });
  }

  if (opts.sweep) {
    timers.push(
      setInterval(() => {
        sweep(deps)
          .then(() => kbSync(deps))
          .catch((e) => console.error("sweep", e));
      }, SWEEP_MS),
    );
  }

  const stop = async () => {
    timers.forEach(clearInterval);
    await boss.stop();
    await db.delete(workers).where(eq(workers.id, id));
    await opts.onStop?.().catch((e) => console.error("stop", e));
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  console.log(`worker ${id} on ${names.join(", ")}`);
}
