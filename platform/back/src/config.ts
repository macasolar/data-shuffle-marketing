import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// Names from docs/PLATFORM-PLAN.md "Secrets and configuration" plus a few tunables.
// Every value is optional here; each entry point asks for what it needs with need().
// An empty value (KEY= in an env file) counts as unset.
const blank = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" ? undefined : v), t);
const optional = blank(z.string().trim().min(1).optional());
const schema = z.object({
  PGHOST: optional,
  PGPORT: blank(z.coerce.number().int().positive().optional()),
  PGDATABASE: optional,
  PGUSER: optional,
  PGPASSWORD: optional,
  // Development and tests: same server, separate database. Never mixed with the PG* credentials above.
  PGDATABASEDEV: optional,
  PGUSERDEV: optional,
  PGPASSWORDDEV: optional,
  // "dev" makes every connection use the *DEV credentials. Set by vitest and by the dev scripts.
  DSM_DB_TARGET: blank(z.enum(["prod", "dev"]).default("prod")),
  KB_MCP_URL: optional,
  KB_API_KEY: optional,
  GEMINI_API_KEY: optional,
  // HS256 key: at least 32 bytes, or a guessable secret signs anyone's token.
  JWT_SECRET: blank(z.string().refine((v) => Buffer.byteLength(v) >= 32, "JWT_SECRET must be at least 32 bytes").optional()),
  TOKEN_KEY: optional,
  GCS_BUCKET: optional,
  // Optional: the PageSpeed API answers without a key too, with a lower quota.
  PAGESPEED_API_KEY: optional,
  // Renderer: brand folder (templates and fonts; default <repo>/marketing/brand) and a Chromium binary (default: Playwright's).
  // Read by render/template-renderer.ts. Site tokens are GITHUB_TOKEN_<NAME>, named by a tenant's settings.site.tokenEnv.
  BRAND_DIR: optional,
  CHROMIUM_PATH: optional,
  GOOGLE_APPLICATION_CREDENTIALS: optional,
  SEED_ADMIN_EMAIL: optional,
  SEED_ADMIN_PASSWORD: optional,
  PORT: blank(z.coerce.number().int().positive().default(3001)),
  // Public origin of the portal, for OAuth redirect URIs (e.g. https://app.iapuru.com).
  PUBLIC_URL: optional,
  // Sign in with Google / Microsoft (routes/sign-in.routes.ts): each button shows only when its client id is set.
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  MICROSOFT_CLIENT_ID: optional,
  MICROSOFT_CLIENT_SECRET: optional,
  // Repo folder with the versioned workflows. Default: <repo>/workflows, next to back/.
  WORKFLOWS_DIR: blank(z.string().default(fileURLToPath(new URL("../../workflows/", import.meta.url)))),
  // Files uploaded to the online-presence checklist (logos, photos, documents). Default: <repo>/platform/uploads, gitignored.
  UPLOADS_DIR: blank(z.string().default(fileURLToPath(new URL("../../uploads/", import.meta.url)))),
  // The portal's task catalogue (sections.json), read by the public API. Default: the portal's file next to back/.
  CATALOGUE_FILE: blank(z.string().default(fileURLToPath(new URL("../../front/src/checklist/sections.json", import.meta.url)))),
  // The release, from version.txt at the repo root (the image build passes APP_VERSION, as the portal does).
  APP_VERSION: blank(z.string().default(() => { try { return readFileSync(fileURLToPath(new URL("../../../version.txt", import.meta.url)), "utf8").trim() || "dev"; } catch { return "dev"; } })),
  CODE_VERSION: blank(z.string().default("dev")),
  MAX_RUNNING_JOBS_PER_TENANT: blank(z.coerce.number().int().positive().default(2)),
  OVER_BUDGET_FACTOR: blank(z.coerce.number().positive().default(3)),
  // What one member (a self-serve user) may spend on AI per calendar month, across all their companies.
  MEMBER_MONTHLY_LIMIT_USD: blank(z.coerce.number().nonnegative().default(1)),
  // Public sign-up closes once this many member accounts exist (all members, however they were created).
  SIGNUP_MAX_USERS: blank(z.coerce.number().int().nonnegative().default(10)),
  TRUST_PROXY: z.string().optional(),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return schema.parse(env);
}

export const config = loadConfig();

/** A required value for this process, or a clear startup error naming the variable. */
export function need<K extends keyof Config>(key: K): NonNullable<Config[K]> {
  const v = config[key];
  if (v === undefined) throw new Error(`${key} is not set (see back/.env.example)`);
  return v as NonNullable<Config[K]>;
}

/** True when the three *DEV variables are set: DB tests run only then. */
export const hasDevDb = (c: Config = config) => Boolean(c.PGDATABASEDEV && c.PGUSERDEV && c.PGPASSWORDDEV);

/**
 * Connection settings for the selected target. The dev target never falls back to the production
 * PGDATABASE / PGUSER / PGPASSWORD: it fails instead.
 */
export function dbSettings(c: Config = config) {
  const host = c.PGHOST;
  const port = c.PGPORT;
  if (c.DSM_DB_TARGET === "dev") {
    if (!host || !hasDevDb(c)) throw new Error("dev database: PGHOST, PGDATABASEDEV, PGUSERDEV and PGPASSWORDDEV must be set");
    return { host, port, database: c.PGDATABASEDEV, user: c.PGUSERDEV, password: c.PGPASSWORDDEV };
  }
  if (!host || !c.PGUSER || !c.PGPASSWORD) throw new Error("PGHOST, PGUSER and PGPASSWORD are not set (see back/.env.example)");
  return { host, port, database: c.PGDATABASE, user: c.PGUSER, password: c.PGPASSWORD };
}
