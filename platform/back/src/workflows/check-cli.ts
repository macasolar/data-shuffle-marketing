// `npm run workflows:check`: exits 1 when any workflow version is invalid or a released one changed.
import { config } from "../config.js";
import { checkWorkflows } from "./lock.js";

const problems = checkWorkflows(config.WORKFLOWS_DIR);
for (const p of problems) console.error(p);
console.log(problems.length ? `${problems.length} problem(s) in ${config.WORKFLOWS_DIR}` : "workflows ok");
process.exit(problems.length ? 1 : 0);
