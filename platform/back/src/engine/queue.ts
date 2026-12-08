// pg-boss as the engine's Queue, in its own schema so it never touches other tables.
import { PgBoss } from "pg-boss";
import { dbSettings } from "../config.js";
import { QUEUES, type Queue, type QueueName, type StepTask } from "./types.js";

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
  return boss;
}

export function bossQueue(boss: PgBoss): Queue {
  return {
    async send(queue: QueueName, task: StepTask, opts = {}) {
      await boss.send(queue, task, { singletonKey: opts.singletonKey, startAfter: opts.startAfterSeconds });
    },
  };
}
