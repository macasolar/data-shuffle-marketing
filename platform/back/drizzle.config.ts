import { defineConfig } from "drizzle-kit";

// `db:generate` works offline from the schema; credentials only matter for drizzle-kit commands that connect.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    host: process.env.PGHOST ?? "localhost",
    port: Number(process.env.PGPORT ?? 5432),
    // drizzle-kit is a dev tool: it only ever sees the dev database.
    database: process.env.PGDATABASEDEV ?? "",
    user: process.env.PGUSERDEV,
    password: process.env.PGPASSWORDDEV,
    ssl: false,
  },
  // The database is shared with repcom and the scraper: never let drizzle-kit see or touch other tables.
  tablesFilter: ["dsm_*"],
});
