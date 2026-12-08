// API entry point. Runs the migrations first (idempotent, under an advisory lock), then listens.
import { buildApp } from "./app.js";
import { config } from "./config.js";
import { getPool } from "./db/client.js";
import { runMigrations } from "./db/migrations.js";
import { createDeps, metricoolAuth } from "./engine/deps.js";
import { bossQueue, startBoss } from "./engine/queue.js";
import { QUEUES } from "./engine/types.js";

await runMigrations(getPool());
const boss = await startBoss();
const deps = createDeps(bossQueue(boss));
const app = await buildApp({
  deps: () => deps,
  oauth: metricoolAuth(),
  queueStats: async () =>
    (await boss.getQueues([...QUEUES])).map((q) => ({ name: q.name, queued: q.queuedCount, active: q.activeCount })),
});
await app.listen({ port: config.PORT, host: "0.0.0.0" });
