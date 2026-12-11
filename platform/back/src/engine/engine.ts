// Job engine: a job is a row, each step a row and a queue task. A finished step queues the next one,
// or the job stops at awaiting_approval until a person decides.
import { claimsOf } from "../checks/index.js";
import type { JobStatus } from "../db/schema.js";
import { releasedVersions, readLock } from "../workflows/lock.js";
import type { StepDef } from "../workflows/loader.js";
import { inputSchema, OUTPUT_SCHEMAS } from "../workflows/schemas.js";
import { backoffSeconds, isTransient } from "./retry.js";
import { runChecks } from "./steps/check.js";
import { HANDLERS } from "./steps/index.js";
import { schemaNameOf } from "./steps/util.js";
import { QUEUE_FOR, StepError, type Deps, type Job, type Step, type StepContext, type Tenant } from "./types.js";

export const TERMINAL: JobStatus[] = ["succeeded", "failed", "cancelled", "over_budget"];
const RERUN_ON_EDIT = new Set<StepDef["kind"]>(["check", "render", "image-generate"]);

export class EngineError extends Error {
  constructor(
    public code: "not_found" | "bad_request" | "conflict" | "unprocessable" | "forbidden",
    message: string,
    public problems?: { where: string; message: string }[],
  ) {
    super(message);
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Job creation: resolves the version, validates the input, stores the job and its steps, starts it. */
export async function createJob(
  deps: Deps,
  q: { tenantId: string; workflowId: string; version?: number; input: unknown; userId: string | null; allowUnreleased?: boolean },
): Promise<Job> {
  const tenant = await deps.store.getTenant(q.tenantId);
  if (!tenant) throw new EngineError("not_found", "Cliente no encontrado");
  const tw = await deps.store.getTenantWorkflow(q.tenantId, q.workflowId);
  if (tw && !tw.enabled) throw new EngineError("bad_request", "Este flujo está desactivado para el cliente");
  const released = releasedVersions(readLock(deps.workflowsDir), q.workflowId);
  const version = q.version ?? tw?.activeVersion ?? released.at(-1);
  if (!version) throw new EngineError("bad_request", "El flujo no tiene una versión publicada; indique una versión");
  // An unreleased version (not in LOCK.json) runs only when the platform admin asks for it explicitly.
  if (!released.includes(version) && !q.allowUnreleased) throw new EngineError("forbidden", `La versión ${version} de ${q.workflowId} no está publicada`);
  let wf;
  try {
    wf = deps.loadWorkflow(q.workflowId, version);
  } catch (e) {
    throw new EngineError("not_found", `Flujo ${q.workflowId} v${version}: ${message(e)}`);
  }
  const input = inputSchema(wf.def.input.fields).safeParse(q.input ?? {});
  if (!input.success) {
    const i = input.error.issues[0];
    throw new EngineError("bad_request", `Datos de entrada inválidos: ${i?.path.join(".")} ${i?.message ?? ""}`.trim());
  }
  const job = await deps.store.insertJob(
    {
      tenantId: q.tenantId,
      workflowId: q.workflowId,
      workflowVersion: version,
      workflowHash: wf.hash,
      input: input.data,
      createdBy: q.userId,
    },
    wf.def.steps.map((s) => ({ stepId: s.id, kind: s.kind })),
  );
  await advance(deps, job.id);
  return (await deps.store.getJob(job.id)) ?? job;
}

async function paused(deps: Deps, tenant: Tenant) {
  return tenant.paused || (await deps.store.isGloballyPaused());
}

/** Moves a job forward: budget gate and concurrency cap on start, then queues the next pending step. */
export async function advance(deps: Deps, jobId: string): Promise<void> {
  const job = await deps.store.getJob(jobId);
  if (!job || TERMINAL.includes(job.status) || job.status === "awaiting_approval") return;
  const tenant = await deps.store.getTenant(job.tenantId);
  if (!tenant || (await paused(deps, tenant))) return; // the sweeper wakes it after unpause
  const steps = await deps.store.listSteps(jobId);
  if (steps.some((s) => s.status === "running" || s.status === "awaiting_approval")) return;

  if (job.status === "queued" || job.status === "waiting_budget") {
    if (tenant.monthlyLimitUsd != null) {
      const spend = await deps.store.monthSpend(tenant.id, deps.now());
      const avg = (await deps.store.avgJobCost(job.workflowId)) ?? 0;
      if (spend + avg > tenant.monthlyLimitUsd) {
        const reason = `Presupuesto del mes: gastado ${spend.toFixed(2)} USD más ${avg.toFixed(2)} USD estimados supera el límite de ${tenant.monthlyLimitUsd.toFixed(2)} USD`;
        if (job.status !== "waiting_budget" || job.error !== reason) await deps.store.updateJob(jobId, { status: "waiting_budget", error: reason });
        return;
      }
    }
    const member = job.createdBy ? await deps.store.memberMonthSpend(job.createdBy, deps.now()) : null;
    if (member != null) {
      const avg = (await deps.store.avgJobCost(job.workflowId)) ?? 0;
      if (member + avg > deps.limits.memberMonthlyUsd) {
        const reason = `Límite de IA por usuario: gastado ${member.toFixed(2)} USD más ${avg.toFixed(2)} USD estimados supera ${deps.limits.memberMonthlyUsd.toFixed(2)} USD este mes`;
        if (job.status !== "waiting_budget" || job.error !== reason) await deps.store.updateJob(jobId, { status: "waiting_budget", error: reason });
        return;
      }
    }
    if ((await deps.store.runningJobs(tenant.id)) >= deps.limits.maxRunningJobsPerTenant) return;
    await deps.store.updateJob(jobId, { status: "running", error: null });
  }

  const next = steps.find((s) => s.status === "pending");
  if (!next) {
    const failed = steps.find((s) => s.status === "failed");
    await deps.store.updateJob(jobId, failed ? { status: "failed", error: failed.error } : { status: "succeeded", error: null });
    return;
  }
  const def = defFor(deps, job, next);
  // Keyed by step and attempt: a duplicate advance never queues the same attempt twice.
  await deps.queue.send(QUEUE_FOR[def.kind], { jobId, stepRowId: next.id }, { singletonKey: `${next.id}:${next.attempt}` });
}

function defFor(deps: Deps, job: Job, step: Step): StepDef {
  const def = deps.loadWorkflow(job.workflowId, job.workflowVersion).def.steps.find((s) => s.id === step.stepId);
  if (!def) throw new StepError(`step ${step.stepId} is not in ${job.workflowId} v${job.workflowVersion}`);
  return def;
}

/** Reviewer edits replace a target's output downstream. Latest approval with edits wins. */
async function effectiveOutput(deps: Deps, steps: Step[], defs: StepDef[], target: string): Promise<unknown> {
  const base = steps.find((s) => s.stepId === target);
  const approvalSteps = steps
    .filter((s) => s.kind === "approval" && s.status === "succeeded")
    .filter((s) => defs.find((d) => d.id === s.stepId && "target" in d && d.target === target))
    .sort((a, b) => b.position - a.position);
  for (const s of approvalSteps) {
    const a = await deps.store.latestApproval(s.id);
    if (a?.decision === "approve" && a.edits != null) return a.edits;
  }
  return base?.output ?? null;
}

function buildContext(deps: Deps, job: Job, tenant: Tenant, step: Step, steps: Step[]): StepContext {
  const workflow = deps.loadWorkflow(job.workflowId, job.workflowVersion);
  const defs = workflow.def.steps;
  const def = defs.find((d) => d.id === step.stepId);
  if (!def) throw new StepError(`step ${step.stepId} is not in ${job.workflowId} v${job.workflowVersion}`);
  return {
    deps,
    job,
    tenant,
    workflow,
    def,
    step,
    steps,
    effectiveOutput: (id) => effectiveOutput(deps, steps, defs, id),
    isApproved: (target) =>
      steps.some(
        (s) => s.kind === "approval" && s.status === "succeeded" && defs.some((d) => d.id === s.stepId && "target" in d && d.target === target),
      ),
    async addCost(kind, usd, ref) {
      if (usd == null) return; // unknown price: the call is recorded, the cost is not guessed
      await deps.store.addCost({ tenantId: job.tenantId, jobId: job.id, kind, amountUsd: usd, ref });
      await deps.store.addJobCost(job.id, usd);
    },
  };
}

/** Queue handler: runs one step. Never throws for a step failure; the outcome is stored. */
export async function runStep(deps: Deps, task: { jobId: string; stepRowId: string }, workerId: string): Promise<void> {
  const job = await deps.store.getJob(task.jobId);
  if (!job || job.status !== "running") return;
  const tenant = await deps.store.getTenant(job.tenantId);
  if (!tenant || (await paused(deps, tenant))) return;
  if (!(await deps.store.claimStep(task.stepRowId, workerId))) return;
  const steps = await deps.store.listSteps(job.id);
  const step = steps.find((s) => s.id === task.stepRowId);
  if (!step) return;

  try {
    const ctx = buildContext(deps, job, tenant, step, steps);
    const result = await HANDLERS[ctx.def.kind](ctx);
    if (result.status === "awaiting_approval") {
      await deps.store.updateStep(step.id, { status: "awaiting_approval", output: result.output ?? null, error: null });
      await deps.store.updateJob(job.id, { status: "awaiting_approval" });
      return;
    }
    await deps.store.updateStep(step.id, { status: "succeeded", output: result.output, error: null, finishedAt: deps.now() });
  } catch (err) {
    const transient = isTransient(err);
    // step.attempt already counts this run (claimStep incremented it).
    if (transient && step.attempt < deps.limits.maxAttempts) {
      await deps.store.updateStep(step.id, { status: "pending", error: message(err), workerId: null });
      await deps.queue.send(
        QUEUE_FOR[defFor(deps, job, step).kind],
        { jobId: job.id, stepRowId: step.id },
        { startAfterSeconds: backoffSeconds(step.attempt), singletonKey: `${step.id}:${step.attempt}` },
      );
      return;
    }
    const output = err instanceof StepError ? (err.output ?? null) : null;
    await deps.store.updateStep(step.id, { status: "failed", error: message(err), output, finishedAt: deps.now() });
    await deps.store.updateJob(job.id, { status: "failed", error: `${step.stepId}: ${message(err)}` });
    return;
  }

  // A running job far above its type's average stops for a person.
  const fresh = await deps.store.getJob(job.id);
  const avg = await deps.store.avgJobCost(job.workflowId);
  if (fresh && avg && avg > 0 && fresh.totalCostUsd > deps.limits.overBudgetFactor * avg) {
    await deps.store.updateJob(job.id, {
      status: "over_budget",
      error: `Costo ${fresh.totalCostUsd.toFixed(4)} USD, más de ${deps.limits.overBudgetFactor} veces el promedio (${avg.toFixed(4)} USD)`,
    });
    return;
  }
  await advance(deps, job.id);
}

/** A reviewer's decision on an approval step. Edits are the full edited output of the target. */
export async function decide(
  deps: Deps,
  q: { jobId: string; stepId: string; decision: "approve" | "reject"; edits?: unknown; comment?: string; userId: string | null },
): Promise<void> {
  const job = await deps.store.getJob(q.jobId);
  if (!job) throw new EngineError("not_found", "Trabajo no encontrado");
  const steps = await deps.store.listSteps(job.id);
  const step = steps.find((s) => s.stepId === q.stepId);
  if (!step) throw new EngineError("not_found", "Paso no encontrado");
  if (step.kind !== "approval" || step.status !== "awaiting_approval") throw new EngineError("conflict", "Este paso no espera una aprobación");
  if (q.decision === "reject" && !q.comment?.trim()) throw new EngineError("bad_request", "Un rechazo necesita un comentario");
  const workflow = deps.loadWorkflow(job.workflowId, job.workflowVersion);
  const def = workflow.def.steps.find((d) => d.id === step.stepId);
  const target = def && "target" in def ? def.target : undefined;

  let edits: unknown = undefined;
  if (q.decision === "approve" && q.edits !== undefined && q.edits !== null && target) {
    const name = schemaNameOf({ workflow }, target);
    const parsed = name ? OUTPUT_SCHEMAS[name].safeParse(q.edits) : { success: true as const, data: q.edits };
    if (!parsed.success) throw new EngineError("bad_request", `Las ediciones no cumplen ${name}: ${parsed.error.issues[0]?.message ?? ""}`);
    edits = parsed.data;
    // Edits skip nothing: every check step on the target runs on them now (plus the URL guard on anything
    // publishable). A failure refuses the decision and leaves the step awaiting approval.
    const tenant = await deps.store.getTenant(job.tenantId);
    if (!tenant) throw new EngineError("not_found", "Cliente no encontrado");
    const checkDefs = workflow.def.steps.filter((d) => d.kind === "check" && d.target === target);
    const problems = [];
    for (const names of checkDefs.length ? checkDefs.map((d) => (d.kind === "check" ? d.checks : [])) : [[]]) {
      const { results } = await runChecks({ deps, tenant, job }, edits, names, name);
      problems.push(...results.flatMap((r) => r.problems));
    }
    if (problems.length) {
      throw new EngineError("unprocessable", `Las ediciones no pasan las comprobaciones: ${problems.map((p) => `${p.where}: ${p.message}`).join("; ")}`, problems);
    }
  }
  await deps.store.insertApproval({ jobStepId: step.id, decidedBy: q.userId, decision: q.decision, edits: edits ?? null, comment: q.comment ?? null });

  if (q.decision === "reject") {
    await deps.store.updateStep(step.id, { status: "failed", error: `Rechazado: ${q.comment}`, finishedAt: deps.now() });
    for (const s of steps.filter((x) => x.status === "pending")) await deps.store.updateStep(s.id, { status: "skipped" });
    await deps.store.updateJob(job.id, { status: "cancelled", error: `Rechazado por el revisor: ${q.comment}` });
    return;
  }

  // Correction rate: entries cited by claims the reviewer changed or removed.
  if (edits !== undefined && target) {
    const before = claimsOf(steps.find((s) => s.stepId === target)?.output ?? {});
    const after = new Set(claimsOf(edits).map((c) => c.text));
    const corrected = [...new Set(before.filter((c) => !after.has(c.text)).flatMap((c) => c.kbEntryIds))];
    if (corrected.length) await deps.store.bumpEntryStats(job.tenantId, corrected, "corrected");
  }
  await deps.store.updateStep(step.id, { status: "succeeded", output: { target, edited: edits !== undefined }, error: null, finishedAt: deps.now() });
  // The edited output is what gets published: its checks and its media (render, image-generate) run again on it
  // before any publish step. advance() takes the first pending step, so these go first.
  if (edits !== undefined && target) {
    const rerun = new Set(workflow.def.steps.filter((d) => RERUN_ON_EDIT.has(d.kind) && "target" in d && d.target === target).map((d) => d.id));
    for (const s of steps.filter((x) => rerun.has(x.stepId) && x.position < step.position)) {
      await deps.store.updateStep(s.id, { status: "pending", attempt: 0, error: null, workerId: null, finishedAt: null });
    }
  }
  await deps.store.updateJob(job.id, { status: "running" });
  await advance(deps, job.id);
}

/** Retries a stopped job from its failed step, or from `fromStepId` and every step after it. */
export async function retry(deps: Deps, jobId: string, fromStepId?: string): Promise<void> {
  const job = await deps.store.getJob(jobId);
  if (!job) throw new EngineError("not_found", "Trabajo no encontrado");
  if (!["failed", "cancelled", "over_budget", "waiting_budget"].includes(job.status)) {
    throw new EngineError("conflict", "Solo se reintenta un trabajo detenido");
  }
  const steps = await deps.store.listSteps(jobId);
  const from = fromStepId ? steps.find((s) => s.stepId === fromStepId) : undefined;
  if (fromStepId && !from) throw new EngineError("not_found", "Paso no encontrado");
  for (const s of steps) {
    const reset = from ? s.position >= from.position : s.status === "failed" || s.status === "skipped";
    if (reset) await deps.store.updateStep(s.id, { status: "pending", attempt: 0, error: null, workerId: null, finishedAt: null });
  }
  await deps.store.updateJob(jobId, { status: "queued", error: null });
  await advance(deps, jobId);
}

export async function cancel(deps: Deps, jobId: string): Promise<void> {
  const job = await deps.store.getJob(jobId);
  if (!job) throw new EngineError("not_found", "Trabajo no encontrado");
  if (TERMINAL.includes(job.status)) throw new EngineError("conflict", "El trabajo ya terminó");
  for (const s of await deps.store.listSteps(jobId)) {
    if (s.status === "pending" || s.status === "awaiting_approval") await deps.store.updateStep(s.id, { status: "skipped" });
  }
  await deps.store.updateJob(jobId, { status: "cancelled", error: "Cancelado" });
}

/** Periodic: fails steps whose worker went silent, then re-advances queued, waiting and running jobs. */
export async function sweep(deps: Deps, stuckAfterSeconds = 120): Promise<void> {
  for (const s of await deps.store.stuckSteps(stuckAfterSeconds)) {
    await deps.store.updateStep(s.id, { status: "failed", error: "Trabado: el worker dejó de responder", finishedAt: deps.now() });
    await deps.store.updateJob(s.jobId, { status: "failed", error: `${s.stepId}: el worker dejó de responder` });
  }
  for (const id of await deps.store.jobsToWake()) await advance(deps, id);
}
