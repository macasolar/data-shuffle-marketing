// `npm run seed:tenant`: tenant 1 (Data-Shuffle) with its settings, and facts/ loaded into the knowledge base
// as confirmed entries tagged with the tenant. Safe to re-run. Needs the PG* and KB_* variables.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { need } from "./config.js";
import { createFactsSource } from "./connectors/facts/index.js";
import { createKnowledgeBase } from "./connectors/kb/index.js";
import { getDb, getPool } from "./db/client.js";
import { dataShuffleSettings, ensureTenant, loadFacts } from "./seed/data-shuffle.js";

const factsDir = fileURLToPath(new URL("../../../marketing/facts/", import.meta.url));
// --skip-kb: create the tenant only, for a local dev database, without writing to the knowledge base.
const skipKb = process.argv.includes("--skip-kb");
const db = getDb();

const { tenant, created } = await ensureTenant(db, dataShuffleSettings(await readFile(join(factsDir, "company.md"), "utf8")));
console.log(created ? `tenant ${tenant.slug} created (${tenant.id})` : `tenant ${tenant.slug} already exists (${tenant.id}), settings left as they are`);

if (skipKb) console.log("--skip-kb: facts not loaded");
else {
  const kb = createKnowledgeBase({ url: need("KB_MCP_URL"), apiKey: need("KB_API_KEY") });
  const counts = await loadFacts(db, kb, tenant.id, await createFactsSource(factsDir).load());
  console.log(`facts: ${counts.confirmed} confirmed into the KB, ${counts.proposed} proposed for review, ${counts.skipped} already loaded`);
}
await getPool().end();
