import { parseTargetUrl, UnsafeUrlError } from "../../connectors/safe-fetch.js";
import { StepError, type StepHandler } from "../types.js";

// Public presence data for the business named in the job input. The URL is checked here and every
// fetch goes through safe-fetch; what comes back is untrusted data for the prompt's data blocks.
// The audit artifact gets its ref now, so the model can put it in deliveryMessage
// ({{steps.<this step>.output.ref}}).
export const auditFetch: StepHandler = async (ctx) => {
  const input = ctx.job.input as { sitio?: unknown; negocio?: unknown; whatsapp?: unknown };
  if (typeof input.sitio !== "string" || !input.sitio.trim()) throw new StepError("falta el sitio a revisar (campo sitio)");
  let site: string;
  try {
    site = parseTargetUrl(input.sitio).toString();
  } catch (e) {
    throw new StepError(e instanceof UnsafeUrlError ? `sitio no permitido: ${e.message}` : String(e));
  }
  const target = {
    site,
    business: typeof input.negocio === "string" && input.negocio.trim() ? input.negocio.trim() : undefined,
    whatsapp: typeof input.whatsapp === "string" && input.whatsapp.trim() ? input.whatsapp.trim() : undefined,
  };
  const art =
    (await ctx.deps.store.findArtifact(ctx.job.id, ctx.step.stepId, 0)) ??
    (await ctx.deps.store.insertArtifact({
      tenantId: ctx.tenant.id,
      jobId: ctx.job.id,
      stepId: ctx.step.stepId,
      kind: "audit",
      network: null,
      itemIndex: 0,
      content: { target },
    }));
  const sources = await ctx.deps.audit.collect({ tenantId: ctx.tenant.id, target });
  return { status: "succeeded", output: { target, ref: art.ref, sources } };
};
