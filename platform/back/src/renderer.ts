// Renderer entry point: the render queue only, in the Chromium image. The browser is closed on SIGTERM.
import { config } from "./config.js";
import { createDeps } from "./engine/deps.js";
import { bossQueue, startBoss } from "./engine/queue.js";
import { startRunner } from "./engine/runner.js";
import { createTemplateRenderer } from "./render/template-renderer.js";

const renderer = createTemplateRenderer({ brandDir: config.BRAND_DIR, executablePath: config.CHROMIUM_PATH });
const boss = await startBoss();
await startRunner(boss, createDeps(bossQueue(boss), { renderer }), { render: 1 }, { sweep: false, onStop: () => renderer.close() });
