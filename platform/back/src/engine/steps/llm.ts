import type { ZodType } from "zod";
import { callLlm } from "../../llm/call.js";
import { isModelAlias } from "../../llm/models.js";
import { OUTPUT_SCHEMAS } from "../../workflows/schemas.js";
import { render } from "../../workflows/template.js";
import { StepError, type StepContext, type StepHandler } from "../types.js";
import { templateContext } from "./util.js";

async function run(ctx: StepContext, target?: string) {
  const def = ctx.def;
  if (def.kind !== "llm" && def.kind !== "llm-review") throw new StepError(`step ${def.id} is not an llm step`);
  if (!isModelAlias(def.model)) throw new StepError(`unknown model alias ${def.model}`);
  const tctx = await templateContext(ctx, target);
  const prompt = render(ctx.workflow.prompts[def.prompt] ?? "", tctx);
  const system = def.system ? render(ctx.workflow.prompts[def.system] ?? "", tctx) : "";
  const output = await callLlm(ctx, {
    alias: def.model,
    system,
    prompt,
    promptPath: def.prompt,
    schema: OUTPUT_SCHEMAS[def.output] as ZodType,
    maxOutputTokens: def.max_output_tokens,
  });
  return { status: "succeeded" as const, output };
}

export const llm: StepHandler = (ctx) => run(ctx);

export const llmReview: StepHandler = (ctx) => {
  if (ctx.def.kind !== "llm-review") throw new StepError(`step ${ctx.def.id} is not llm-review`);
  return run(ctx, ctx.def.target);
};
