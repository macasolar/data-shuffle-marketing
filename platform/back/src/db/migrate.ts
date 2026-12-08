// `npm run db:migrate:dev` (dev database). In production the API runs the same migrations on startup.
import { getPool } from "./client.js";
import { runMigrations } from "./migrations.js";

await runMigrations(getPool());
await getPool().end();
