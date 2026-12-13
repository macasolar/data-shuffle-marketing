// Worker entry point: queues llm, publish, metrics, audit and webhook, the sweeper, and the history jobs.
import { monthlyVersions, purgeHistory } from "./api/history.js";
import { createDeps } from "./engine/deps.js";
import { bossQueue, startBoss } from "./engine/queue.js";
import { startRunner } from "./engine/runner.js";
import { HISTORY_QUEUES } from "./engine/types.js";

const boss = await startBoss();
await startRunner(boss, createDeps(bossQueue(boss)), { llm: 2, publish: 1, metrics: 1, audit: 1, webhook: 2 }, { sweep: true });
// pg-boss keeps one schedule per queue, so a second worker does not double them.
await boss.schedule(HISTORY_QUEUES.purge, "30 3 * * *");
await boss.schedule(HISTORY_QUEUES.monthly, "0 4 1 * *");
await boss.work(HISTORY_QUEUES.purge, async () => console.log("history purge", await purgeHistory()));
await boss.work(HISTORY_QUEUES.monthly, async () => console.log("monthly versions", await monthlyVersions()));
