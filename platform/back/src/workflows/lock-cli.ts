// `npm run workflows:lock [-- social-post/v1 ...]`: releases versions by recording their hash in LOCK.json.
import { config } from "../config.js";
import { lockWorkflows } from "./lock.js";

try {
  const added = lockWorkflows(config.WORKFLOWS_DIR, process.argv.slice(2));
  console.log(added.length ? `locked ${added.join(", ")}` : "nothing new to lock");
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
