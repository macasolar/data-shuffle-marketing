// `npm run seed`: the first platform admin from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD, and the dated
// model prices from llm/prices.ts. Safe to re-run.
import { hashPassword } from "./auth/password.js";
import { need } from "./config.js";
import { getDb, getPool } from "./db/client.js";
import { modelPrices, users } from "./db/schema.js";
import { PRICES } from "./llm/prices.js";

const email = need("SEED_ADMIN_EMAIL").toLowerCase();
const password = need("SEED_ADMIN_PASSWORD");
if (password.length < 12) throw new Error("SEED_ADMIN_PASSWORD must be at least 12 characters");

const db = getDb();
const created = await db
  .insert(users)
  .values({ email, passwordHash: await hashPassword(password), role: "platform_admin", tenantId: null })
  .onConflictDoNothing({ target: users.email })
  .returning({ id: users.id });
console.log(created.length ? `platform admin ${email} created` : `${email} already exists`);

await db.insert(modelPrices).values(PRICES).onConflictDoNothing();
console.log(`${PRICES.length} price rows present`);
await getPool().end();
