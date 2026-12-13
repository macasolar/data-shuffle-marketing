import type { ZodType } from "zod";
import type {
  AuditSources,
  ImageGenerator,
  KnowledgeBase,
  MediaStore,
  MetricoolClient,
  SiteConnector,
  TemplateRenderer,
} from "../connectors/types.js";
import type { ArtifactKind, ArtifactStatus, CostKind, JobStatus, StepStatus, TenantSettings } from "../db/schema.js";
import type { PriceRow } from "../llm/prices.js";
import type { LoadedVersion, StepDef, StepKind } from "../workflows/loader.js";

export const QUEUES = ["llm", "publish", "metrics", "audit", "render"] as const;
/** Signed webhook deliveries: their own queue, with pg-boss retries (the step queues retry in the engine). */
export const WEBHOOK_QUEUE = "webhook";
/** Scheduled by the worker: the daily purge of old history and the monthly version of each active company. */
export const HISTORY_QUEUES = { purge: "history-purge", monthly: "history-monthly" } as const;
export type QueueName = (typeof QUEUES)[number];

// Which worker runs each step kind. Cheap bookkeeping kinds ride on the llm queue.
export const QUEUE_FOR: Record<StepKind, QueueName> = {
  "kb-retrieve": "llm",
  llm: "llm",
  "llm-review": "llm",
  check: "llm",
  approval: "llm",
  "kb-propose": "llm",
  "site-list": "llm",
  "image-generate": "llm",
  render: "render",
  "metricool-schedule": "publish",
  "site-propose": "publish",
  "metrics-fetch": "metrics",
  "audit-fetch": "audit",
  "url-fetch": "audit",
};

export type Tenant = { id: string; slug: string; name: string; settings: TenantSettings; monthlyLimitUsd: number | null; paused: boolean };

export type Job = {
  id: string;
  tenantId: string;
  workflowId: string;
  workflowVersion: number;
  workflowHash: string;
  input: Record<string, unknown>;
  status: JobStatus;
  createdBy: string | null;
  totalCostUsd: number;
  error: string | null;
  createdAt: Date;
};

export type Step = {
  id: string; // row id
  jobId: string;
  position: number;
  stepId: string;
  kind: string;
  status: StepStatus;
  attempt: number;
  workerId: string | null;
  output: unknown;
  error: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
};

export type Approval = { id: string; jobStepId: string; decidedBy: string | null; decision: "approve" | "reject"; edits: unknown; comment: string | null };

export type Artifact = {
  id: string;
  tenantId: string;
  jobId: string | null;
  stepId: string | null;
  kind: ArtifactKind;
  network: string | null;
  itemIndex: number;
  content: unknown;
  mediaUrl: string | null;
  externalId: string | null;
  status: ArtifactStatus;
  ref: string;
};

export type LlmCallRow = {
  tenantId: string;
  jobId: string;
  stepId: string;
  provider: string;
  model: string;
  promptPath: string | null;
  promptHash: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  latencyMs: number;
  prompt: string;
  response: string;
};

/** Persistence the engine needs. PgStore in production, an in-memory fake in tests. */
export interface Store {
  getTenant(id: string): Promise<Tenant | undefined>;
  isGloballyPaused(): Promise<boolean>;
  getTenantWorkflow(tenantId: string, workflowId: string): Promise<{ activeVersion: number | null; enabled: boolean } | undefined>;

  insertJob(job: Omit<Job, "id" | "status" | "totalCostUsd" | "error" | "createdAt">, steps: { stepId: string; kind: string }[]): Promise<Job>;
  getJob(id: string): Promise<Job | undefined>;
  updateJob(id: string, patch: { status?: JobStatus; error?: string | null }): Promise<void>;
  addJobCost(jobId: string, usd: number): Promise<void>;
  /** Jobs the sweeper re-advances: queued, waiting_budget and running. */
  jobsToWake(): Promise<string[]>;

  listSteps(jobId: string): Promise<Step[]>;
  /** pending -> running with attempt + 1. False when another worker got it first. */
  claimStep(stepRowId: string, workerId: string): Promise<boolean>;
  updateStep(stepRowId: string, patch: Partial<Pick<Step, "status" | "attempt" | "output" | "error" | "workerId" | "finishedAt">>): Promise<void>;
  /** Running steps whose worker has been silent longer than `seconds`. */
  stuckSteps(seconds: number): Promise<Step[]>;

  latestApproval(stepRowId: string): Promise<Approval | undefined>;
  insertApproval(a: Omit<Approval, "id">): Promise<void>;

  monthSpend(tenantId: string, now: Date): Promise<number>;
  /** This month's spend on jobs the user started, across companies; null when the user is not a member. */
  memberMonthSpend(userId: string, now: Date): Promise<number | null>;
  /** Average total cost of finished jobs of this workflow, or null with no history. */
  avgJobCost(workflowId: string): Promise<number | null>;
  runningJobs(tenantId: string): Promise<number>;

  prices(provider: string, model: string): Promise<PriceRow[]>;
  recordLlmCall(row: LlmCallRow): Promise<void>;
  addCost(row: { tenantId: string; jobId: string | null; kind: CostKind; amountUsd: number; ref?: string }): Promise<void>;

  findArtifact(jobId: string, stepId: string, itemIndex: number): Promise<Artifact | undefined>;
  /** Creates the artifact with a fresh ref (or the given one), unique per tenant. */
  insertArtifact(
    a: Omit<Artifact, "id" | "ref" | "externalId" | "status" | "mediaUrl"> & { status?: ArtifactStatus; mediaUrl?: string | null; ref?: string },
  ): Promise<Artifact>;
  updateArtifact(id: string, patch: Partial<Pick<Artifact, "status" | "externalId" | "mediaUrl" | "content">>): Promise<void>;
  setClicks(tenantId: string, externalId: string, clicks: number): Promise<void>;
  /** This tenant's published pieces with these Metricool ids, with the leads logged against each. */
  piecesByExternalIds(tenantId: string, externalIds: string[]): Promise<{ externalId: string; ref: string; content: unknown; leads: number }[]>;

  insertKbProposals(rows: { tenantId: string; jobId: string; source: string; content: string; reason: string }[]): Promise<void>;
  insertKbEval(row: { tenantId: string; jobId: string; coverage: number | null; gaps: unknown; staleCited: number }): Promise<void>;
  bumpEntryStats(tenantId: string, entryIds: string[], field: "cited" | "corrected"): Promise<void>;
}

export type SendOptions = { startAfterSeconds?: number; singletonKey?: string };
export type StepTask = { jobId: string; stepRowId: string };

export type WebhookTask = { webhookId: string; payload: { id: string; event: string; company_id: string; at: string; data: unknown } };

export interface Queue {
  send(queue: QueueName | typeof WEBHOOK_QUEUE, task: StepTask | WebhookTask, opts?: SendOptions): Promise<void>;
}

export type LlmRequest = {
  provider: string;
  model: string;
  system: string;
  prompt: string;
  schema: ZodType;
  maxOutputTokens: number;
};

export type LlmResponse = { object: unknown; text: string; tokensIn: number | undefined; tokensOut: number | undefined };

/** One structured call, no tools (guardrail 1). The Vercel AI SDK in production. */
export interface LlmClient {
  generate(req: LlmRequest): Promise<LlmResponse>;
}

/** Everything a handler may reach, per process. Tests pass fakes. */
export type Deps = {
  store: Store;
  queue: Queue;
  llm: LlmClient;
  kb: KnowledgeBase;
  metricool: (tenantId: string, scope: "read" | "write") => MetricoolClient;
  site: (tenantId: string) => SiteConnector;
  media: MediaStore;
  renderer: TemplateRenderer;
  images: ImageGenerator;
  audit: AuditSources;
  workflowsDir: string;
  loadWorkflow: (id: string, version: number) => LoadedVersion;
  now: () => Date;
  limits: { maxRunningJobsPerTenant: number; overBudgetFactor: number; maxAttempts: number; memberMonthlyUsd: number };
};

export type StepContext = {
  deps: Deps;
  job: Job;
  tenant: Tenant;
  workflow: LoadedVersion;
  def: StepDef;
  step: Step;
  steps: Step[];
  /** The output of a step with any reviewer edits applied. */
  effectiveOutput(stepId: string): Promise<unknown>;
  /** True when an approval step for `target` has been approved. */
  isApproved(target: string): boolean;
  /** Adds a cost to the ledger and to the job's total. */
  addCost(kind: CostKind, usd: number | null, ref?: string): Promise<void>;
};

export type StepResult = { status: "succeeded"; output: unknown } | { status: "awaiting_approval"; output?: unknown };

export type StepHandler = (ctx: StepContext) => Promise<StepResult>;

/** A failure worth retrying: timeout, rate limit, 5xx. Anything else stops the job for a person. */
export class TransientError extends Error {}

/** A failure a person must look at (bad output, missing approval, missing setting). Never retried. */
export class StepError extends Error {
  constructor(
    message: string,
    public output?: unknown, // kept on the step, e.g. the check results that failed
  ) {
    super(message);
  }
}
