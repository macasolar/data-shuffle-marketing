import { defineConfig } from "vitest/config";

// Tests never read .env and never use the production PG* credentials: the dev target makes every
// connection use PGDATABASEDEV / PGUSERDEV / PGPASSWORDDEV, and DB tests skip unless those are set.
process.env.DSM_DB_TARGET = "dev";
for (const k of ["PGDATABASE", "PGUSER", "PGPASSWORD"]) delete process.env[k];

export default defineConfig({ test: { include: ["tests/**/*.test.ts"], testTimeout: 30_000 } });
