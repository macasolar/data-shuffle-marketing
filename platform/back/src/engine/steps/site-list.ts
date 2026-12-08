import type { StepHandler } from "../types.js";
import { defOf } from "./util.js";

// Existing posts, so a new article can link to published ones.
export const siteList: StepHandler = async (ctx) => {
  const def = defOf(ctx, "site-list");
  const items = await ctx.deps.site(ctx.tenant.id).list(def.type);
  return { status: "succeeded", output: { type: def.type, items } };
};
