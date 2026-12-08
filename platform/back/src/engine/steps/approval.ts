import type { StepHandler } from "../types.js";
import { defOf } from "./util.js";

// Stops the job; engine.decide() resumes it with the reviewer's decision and edits.
export const approval: StepHandler = async (ctx) => {
  const def = defOf(ctx, "approval");
  return { status: "awaiting_approval", output: { target: def.target } };
};
