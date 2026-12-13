// pg-boss as the engine's Queue, in its own schema so it never touches other tables.
import { PgBoss } from "pg-boss";
import { dbSettings } from "../config.js";
import { HISTORY_QUEUES, QUEUES, type Queue, WEBHOOK_QUEUE } from "./types.js";

export const PGBOSS_SCHEMA = "dsm_pgboss";

export async function startBoss(): Promise<PgBoss> {
  const boss = new PgBoss({ ...dbSettings(), schema: PGBOSS_SCHEMA });
  boss.on("error", (err) => console.error("pg-boss", err));
  await boss.start();
  for (const name of QUEUES) {
    // exclusive + singletonKey "<step>:<attempt>": one task per step attempt, queued or active.
    // retryLimit 0: the engine owns retries (transient errors only).
    await boss.createQueue(name, { policy: "exclusive", retryLimit: 0 }).catch((e: Error) => {
      if (!/exists/i.test(e.message)) throw e;
    });
  }
  // Webhooks: a plain queue; each job is retried 3 times with backoff by pg-boss (see send below).
  await boss.createQueue(WEBHOOK_QUEUE).catch((e: Error) => {
    if (!/exists/i.test(e.message)) throw e;
  });
  for (const name of Object.values(HISTORY_QUEUES)) {
    await boss.createQueue(name).catch((e: Error) => {
      if (!/exists/i.test(e.message)) throw e;
    });
  }
  return boss;
}

export function bossQueue(boss: PgBoss): Queue {
  return {
    async send(queue, task, opts = {}) {
      const retry = queue === WEBHOOK_QUEUE ? { retryLimit: 3, retryDelay: 30, retryBackoff: true } : {};
      await boss.send(queue, task, { singletonKey: opts.singletonKey, startAfter: opts.startAfterSeconds, ...retry });
    },
  };
}
