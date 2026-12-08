// Worker entry point: queues llm, publish, metrics and audit, plus the sweeper.
import { createDeps } from "./engine/deps.js";
import { bossQueue, startBoss } from "./engine/queue.js";
import { startRunner } from "./engine/runner.js";

const boss = await startBoss();
await startRunner(boss, createDeps(bossQueue(boss)), { llm: 2, publish: 1, metrics: 1, audit: 1 }, { sweep: true });
