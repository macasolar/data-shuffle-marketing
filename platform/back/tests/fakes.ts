// In-memory Store, Queue and connectors for engine tests. No network, no database.
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { KbEntry, MetricoolClient, MetricoolPostInput, MetricoolScheduledPost } from "../src/connectors/types.js";
import { stubAuditSources, stubSite } from "../src/connectors/stubs.js";
import { newRef } from "../src/engine/links.js";
import type { Approval, Artifact, Deps, Job, LlmRequest, Step, Store, StepTask, Tenant } from "../src/engine/types.js";
import { PRICES } from "../src/llm/prices.js";
import { loadVersion } from "../src/workflows/loader.js";
import { lockWorkflows } from "../src/workflows/lock.js";
import type { SocialPostsOutput } from "../src/workflows/schemas.js";

export class MemoryStore implements Store {
  tenants = new Map<string, Tenant>();
  jobs = new Map<string, Job>();
  steps: Step[] = [];
  approvals: (Approval & { at: number })[] = [];
  artifacts: Artifact[] = [];
  costs: { tenantId: string; jobId: string | null; kind: string; amountUsd: number }[] = [];
  llmCalls: unknown[] = [];
  proposals: unknown[] = [];
  evals: unknown[] = [];
  stats = new Map<string, { cited: number; corrected: number }>();
  globallyPaused = false;
  history: { workflowId: string; totalCostUsd: number }[] = [];
  tenantWorkflows = new Map<string, { activeVersion: number | null; enabled: boolean }>();
  private seq = 0;

  async getTenant(id: string) {
    return this.tenants.get(id);
  }
  async isGloballyPaused() {
    return this.globallyPaused;
  }
  async getTenantWorkflow(tenantId: string, workflowId: string) {
    return this.tenantWorkflows.get(`${tenantId}/${workflowId}`);
  }
  async insertJob(job: Omit<Job, "id" | "status" | "totalCostUsd" | "error" | "createdAt">, steps: { stepId: string; kind: string }[]) {
    const j: Job = { ...job, id: randomUUID(), status: "queued", totalCostUsd: 0, error: null, createdAt: new Date() };
    this.jobs.set(j.id, j);
    steps.forEach((s, position) =>
      this.steps.push({ id: randomUUID(), jobId: j.id, position, stepId: s.stepId, kind: s.kind, status: "pending", attempt: 0, workerId: null, output: null, error: null, startedAt: null, finishedAt: null }),
    );
    return { ...j };
  }
  async getJob(id: string) {
    const j = this.jobs.get(id);
    return j && { ...j };
  }
  async updateJob(id: string, patch: Partial<Job>) {
    Object.assign(this.jobs.get(id)!, patch);
  }
  async addJobCost(jobId: string, usd: number) {
    this.jobs.get(jobId)!.totalCostUsd += usd;
  }
  async jobsToWake() {
    return [...this.jobs.values()].filter((j) => ["queued", "waiting_budget", "running"].includes(j.status)).map((j) => j.id);
  }
  async listSteps(jobId: string) {
    return this.steps.filter((s) => s.jobId === jobId).sort((a, b) => a.position - b.position).map((s) => ({ ...s }));
  }
  async claimStep(id: string, workerId: string) {
    const s = this.steps.find((x) => x.id === id);
    if (!s || s.status !== "pending") return false;
    Object.assign(s, { status: "running", attempt: s.attempt + 1, workerId, startedAt: new Date() });
    return true;
  }
  async updateStep(id: string, patch: Partial<Step>) {
    Object.assign(this.steps.find((s) => s.id === id)!, patch);
  }
  async stuckSteps() {
    return [];
  }
  async latestApproval(stepRowId: string) {
    return this.approvals.filter((a) => a.jobStepId === stepRowId).sort((a, b) => b.at - a.at)[0];
  }
  async insertApproval(a: Omit<Approval, "id">) {
    this.approvals.push({ ...a, id: randomUUID(), at: ++this.seq });
  }
  async monthSpend(tenantId: string) {
    return this.costs.filter((c) => c.tenantId === tenantId).reduce((a, c) => a + c.amountUsd, 0);
  }
  members = new Set<string>();
  async memberMonthSpend(userId: string) {
    if (!this.members.has(userId)) return null;
    const mine = new Set([...this.jobs.values()].filter((j) => j.createdBy === userId).map((j) => j.id));
    return this.costs.filter((c) => c.jobId && mine.has(c.jobId)).reduce((a, c) => a + c.amountUsd, 0);
  }
  async avgJobCost(workflowId: string) {
    const h = this.history.filter((x) => x.workflowId === workflowId);
    return h.length ? h.reduce((a, x) => a + x.totalCostUsd, 0) / h.length : null;
  }
  async runningJobs(tenantId: string) {
    return [...this.jobs.values()].filter((j) => j.tenantId === tenantId && j.status === "running").length;
  }
  async prices() {
    return PRICES;
  }
  async recordLlmCall(row: unknown) {
    this.llmCalls.push(row);
  }
  async addCost(row: { tenantId: string; jobId: string | null; kind: string; amountUsd: number }) {
    this.costs.push(row);
  }
  async findArtifact(jobId: string, stepId: string, itemIndex: number) {
    const a = this.artifacts.find((x) => x.jobId === jobId && x.stepId === stepId && x.itemIndex === itemIndex);
    return a && { ...a };
  }
  async insertArtifact(a: Omit<Artifact, "id" | "ref" | "externalId" | "status" | "mediaUrl"> & { status?: Artifact["status"]; mediaUrl?: string | null; ref?: string }) {
    if (a.ref && this.artifacts.some((x) => x.tenantId === a.tenantId && x.ref === a.ref)) throw new Error("duplicate ref");
    const row: Artifact = { ...a, id: randomUUID(), ref: a.ref ?? newRef(), externalId: null, status: a.status ?? "pending", mediaUrl: a.mediaUrl ?? null };
    this.artifacts.push(row);
    return { ...row };
  }
  async updateArtifact(id: string, patch: Partial<Artifact>) {
    Object.assign(this.artifacts.find((a) => a.id === id)!, patch);
  }
  async setClicks(tenantId: string, externalId: string, clicks: number) {
    for (const a of this.artifacts) if (a.tenantId === tenantId && a.externalId === externalId) (a as Artifact & { clicks?: number }).clicks = clicks;
  }
  leadsByArtifact = new Map<string, number>();
  async piecesByExternalIds(tenantId: string, ids: string[]) {
    return this.artifacts
      .filter((a) => a.tenantId === tenantId && a.externalId && ids.includes(a.externalId))
      .map((a) => ({ externalId: a.externalId!, ref: a.ref, content: a.content, leads: this.leadsByArtifact.get(a.id) ?? 0 }));
  }
  async insertKbProposals(rows: unknown[]) {
    this.proposals.push(...rows);
  }
  async insertKbEval(row: unknown) {
    this.evals.push(row);
  }
  async bumpEntryStats(tenantId: string, ids: string[], field: "cited" | "corrected") {
    for (const id of ids) {
      const k = `${tenantId}/${id}`;
      const s = this.stats.get(k) ?? { cited: 0, corrected: 0 };
      s[field]++;
      this.stats.set(k, s);
    }
  }
}

export class FakeQueue {
  sent: { queue: string; task: StepTask; startAfterSeconds?: number; singletonKey?: string }[] = [];
  async send(queue: string, task: StepTask, opts: { startAfterSeconds?: number; singletonKey?: string } = {}) {
    // Same semantics as the exclusive pg-boss queue: one task per key while it is pending.
    if (opts.singletonKey && this.sent.some((s) => s.singletonKey === opts.singletonKey)) return;
    this.sent.push({ queue, task, ...opts });
  }
  /** Runs queued tasks until none is left (ignoring startAfter). */
  async drain(run: (task: StepTask) => Promise<void>, max = 100) {
    for (let i = 0; i < max && this.sent.length; i++) await run(this.sent.shift()!.task);
  }
}

export class FakeMetricool implements MetricoolClient {
  posts: (MetricoolPostInput & { id: string })[] = [];
  failNextSchedule: Error | null = null;
  async listBrands() {
    return [];
  }
  async schedulePost(p: MetricoolPostInput) {
    if (this.failNextSchedule) {
      const e = this.failNextSchedule;
      this.failNextSchedule = null;
      // Simulates "sent, then crashed before the id was saved".
      this.posts.push({ ...p, id: `m${this.posts.length + 1}` });
      throw e;
    }
    const id = `m${this.posts.length + 1}`;
    this.posts.push({ ...p, id });
    return { id };
  }
  async getScheduledPosts(): Promise<MetricoolScheduledPost[]> {
    return this.posts.map((p) => ({ id: p.id, network: p.network, text: p.text, publishAt: p.publishAt }));
  }
  async getPostMetrics() {
    return this.metrics;
  }
  async getAnalytics() {
    return {};
  }
  async bestTime() {
    return null;
  }
  metrics: { postId: string; network: string; clicks: number | null; impressions: number | null; interactions: number | null }[] = [];
  async getGbpSearchKeywords() {
    return [{ keyword: "software panamá", impressions: 12 }];
  }
}

export const TENANT_A = "00000000-0000-4000-8000-00000000000a";
export const TENANT_B = "00000000-0000-4000-8000-00000000000b";

export const entry = (id: string, over: Partial<KbEntry> = {}): KbEntry => ({
  id,
  tenantId: TENANT_A,
  content: `hecho ${id}`,
  status: "confirmed",
  kind: "general",
  confirmedAt: "2026-12-01",
  ...over,
});

export function samplePosts(over: Partial<SocialPostsOutput["posts"][number]> = {}): SocialPostsOutput {
  return {
    posts: [
      {
        network: "linkedin",
        postType: "dato",
        hookOptions: ["Uno", "Dos", "Tres"],
        text: "Cuatro áreas, cuatro hojas de cálculo.",
        cta: "diagnostico",
        hashtags: ["datos"],
        template: "linkedin",
        templateFields: { kicker: "Datos", titulo: "Un número", cuerpo: "Breve", cta: "Escríbanos" },
        altText: "Imagen",
        linkTarget: "/servicios/datos/",
        claims: [{ text: "hacemos datos", kbEntryIds: ["e1"] }],
        ...over,
      },
    ],
    gaps: [],
    kbProposals: [{ content: "nuevo dato", reason: "lo dijo el cliente" }],
    questionsForReviewer: [],
  };
}

/** Writes a workflow version into a temp folder. */
export function writeWorkflow(root: string, id: string, version: number, yaml: string, prompts: Record<string, string> = {}) {
  const dir = join(root, id, `v${version}`);
  for (const [p, c] of Object.entries({ "workflow.yaml": yaml, ...prompts })) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), c);
  }
}

export const tempRoot = () => mkdtempSync(join(tmpdir(), "dsm-wf-"));

export const SOCIAL_YAML = `id: social
version: 1
title: Social
input:
  fields:
    - { name: tema, label: Tema, type: text, required: true }
    - { name: notas, label: Notas, type: textarea }
steps:
  - { id: facts, kind: kb-retrieve, query: "{{input.tema}}" }
  - { id: write, kind: llm, system: prompts/sistema.md, prompt: prompts/escribir.md, output: SocialPostsOutput, model: default-writer, max_output_tokens: 1000 }
  - { id: checks, kind: check, target: write, checks: [em-dash, word-limits, banned-phrases, citations] }
  - { id: approve, kind: approval, target: write }
  - { id: proposals, kind: kb-propose, target: write }
  - { id: schedule, kind: metricool-schedule, target: write }
`;

export const SOCIAL_PROMPTS = {
  "prompts/sistema.md": "Eres el redactor de {{tenant.name}}.",
  "prompts/escribir.md": "Tema: {{input.tema}}\nNotas: {{input.notas}}\nHechos: {{facts}}",
};

export function makeDeps(over: Partial<Deps> & { llmOutputs?: unknown[] } = {}) {
  const root = tempRoot();
  writeWorkflow(root, "social", 1, SOCIAL_YAML, SOCIAL_PROMPTS);
  lockWorkflows(root); // jobs run only on released versions
  const store = new MemoryStore();
  store.tenants.set(TENANT_A, {
    id: TENANT_A,
    slug: "a",
    name: "Cliente A",
    settings: { siteUrl: "https://a.example", whatsapp: "+507 6000-0000", metricool: { brandId: "b1" } },
    monthlyLimitUsd: 10,
    paused: false,
  });
  store.tenants.set(TENANT_B, { id: TENANT_B, slug: "b", name: "Cliente B", settings: {}, monthlyLimitUsd: null, paused: false });
  const queue = new FakeQueue();
  const metricool = new FakeMetricool();
  const outputs = [...(over.llmOutputs ?? [samplePosts()])];
  const llmRequests: LlmRequest[] = [];
  const kbEntries: KbEntry[] = [entry("e1"), entry("x1", { tenantId: TENANT_B }), entry("p1", { status: "proposed" })];
  const deps: Deps = {
    store,
    queue,
    llm: {
      async generate(req) {
        llmRequests.push(req);
        const object = outputs.shift();
        if (object instanceof Error) throw object;
        return { object, text: JSON.stringify(object), tokensIn: 1000, tokensOut: 500 };
      },
    },
    kb: {
      search: async () => kbEntries,
      getEntries: async (_t, ids) => kbEntries.filter((e) => ids.includes(e.id)),
      addConfirmed: async () => ({ id: "new" }),
    },
    metricool: () => metricool,
    site: () => stubSite(),
    media: { put: async (_t, name) => ({ url: `https://media.example/${name}` }) },
    renderer: { render: async () => ({ pngs: [Buffer.from("png")] }) },
    images: { generate: async (r) => ({ png: Buffer.from("img"), model: r.model, costUsd: 0.03 }) },
    audit: stubAuditSources,
    workflowsDir: root,
    loadWorkflow: (id, v) => loadVersion(root, id, v),
    now: () => new Date("2026-12-06T15:00:00Z"),
    limits: { maxRunningJobsPerTenant: 2, overBudgetFactor: 3, maxAttempts: 3, memberMonthlyUsd: 1 },
    ...over,
  };
  return { deps, store, queue, metricool, llmRequests, kbEntries, root };
}
