import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { dbSettings } from "../config.js";
import * as schema from "./schema.js";

function connect() {
  // Explicit settings, so pg never picks up PG* on its own (tests and dev scripts use the *DEV ones).
  const pool = new pg.Pool({ ...dbSettings(), max: 5 });
  return { pool, db: drizzle(pool, { schema }) };
}

let conn: ReturnType<typeof connect> | undefined;

// Lazy, so importing the app (unit tests, CLIs) never opens a connection.
export const getPool = () => (conn ??= connect()).pool;
export const getDb = () => (conn ??= connect()).db;
export type Db = ReturnType<typeof getDb>;
