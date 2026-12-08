// Contract between the portal and the API: the real route handlers, fed rows shaped like the database's
// (typed with drizzle's $inferSelect), must answer what front/src/api/types.ts declares. The zod schemas below
// mirror those front types; change both together. No database: db/client.js is replaced by a chain that
// answers each awaited query with the next queued result.
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import type * as schema from "../src/db/schema.js";

const results: unknown[][] = [];
// Every builder method returns the chain; awaiting it consumes the next queued result.
const chain: object = new Proxy(function () {}, {
  get: (_t, prop) =>
    prop === "then"
      ? (ok: (v: unknown) => void, fail: (e: unknown) => void) => {
          const next = results.shift();
          return next ? ok(next) : fail(new Error("contract test: no queued result for this query"));
        }
      : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));

const { buildApp } = await import("../src/app.js");
const { hashPassword } = await import("../src/auth/password.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");

// ---------- Mirrors of front/src/api/types.ts ----------

const id = z.string().min(1);
const iso = z.iso.datetime({ offset: true });
const role = z.enum(["platform_admin", "tenant_admin", "reviewer"]);
const User = z.object({ id, tenantId: id.nullable(), email: z.string(), role, createdAt: iso });
const Connection = z.object({ provider: z.literal("metricool"), scope: z.enum(["read", "write"]), expiresAt: iso.nullable() });
const Tenant = z.object({
  id,
  slug: z.string(),
  name: z.string(),
  settings: z.record(z.string(), z.unknown()),
  monthlyLimitUsd: z.number().nullable(),
  paused: z.boolean(),
  createdAt: iso,
  connections: z.array(Connection).optional(),
});
const LoginResponse = z.object({ token: z.string(), user: User });
const Me = z.object({ user: User, tenant: Tenant.nullable() });
const InputField = z.object({
  name: z.string(),
  label: z.string(),
  type: z.enum(["text", "textarea", "number", "select", "multiselect", "date", "url", "boolean"]),
  required: z.boolean().optional(),
  options: z.array(z.union([z.string(), z.object({ value: z.string(), label: z.string() })])).optional(),
  help: z.string().optional(),
  default: z.unknown().optional(),
});
const WorkflowSummary = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  activeVersion: z.number().int().nullable(),
  enabled: z.boolean(),
  en: z
    .object({
      title: z.string(),
      description: z.string().optional(),
      fields: z.record(z.string(), z.object({ label: z.string().optional(), options: z.record(z.string(), z.string()).optional() })).optional(),
    })
    .optional(),
  versions: z.array(z.object({ version: z.number().int(), title: z.string(), description: z.string().nullable(), released: z.boolean(), input: z.object({ fields: z.array(InputField) }) })).min(1),
});
const jobStatus = z.enum(["queued", "running", "awaiting_approval", "succeeded", "failed", "cancelled", "over_budget", "waiting_budget"]);
const Job = z.object({
  id,
  tenantId: id,
  workflowId: z.string(),
  workflowVersion: z.number().int(),
  workflowHash: z.string(),
  input: z.record(z.string(), z.unknown()),
  status: jobStatus,
  createdBy: id.nullable(),
  totalCostUsd: z.number(),
  error: z.string().nullable(),
  createdAt: iso,
  updatedAt: iso,
});
const JobStep = z.object({
  id,
  stepId: z.string(),
  kind: z.string(),
  status: z.enum(["pending", "running", "awaiting_approval", "succeeded", "failed", "skipped"]),
  attempt: z.number().int(),
  workerId: z.string().nullable(),
  output: z.unknown(),
  error: z.string().nullable(),
  startedAt: iso.nullable(),
  finishedAt: iso.nullable(),
  target: z.string().nullable().optional(),
});
const LlmCall = z.object({
  id,
  stepId: z.string().nullable(),
  provider: z.string(),
  model: z.string(),
  promptPath: z.string().nullable(),
  promptHash: z.string().nullable(),
  tokensIn: z.number().nullable(),
  tokensOut: z.number().nullable(),
  costUsd: z.number().nullable(),
  latencyMs: z.number().nullable(),
  prompt: z.string().nullable().optional(),
  response: z.string().nullable().optional(),
  createdAt: iso,
});
const Artifact = z.object({
  id,
  ref: z.string(),
  stepId: z.string().nullable(),
  kind: z.enum(["social_post", "article", "image", "audit", "plan"]),
  network: z.string().nullable(),
  content: z.record(z.string(), z.unknown()).nullable(),
  mediaUrl: z.string().nullable(),
  externalId: z.string().nullable(),
  status: z.string(),
  createdAt: iso,
});
const Approval = z.object({
  id,
  jobStepId: id,
  stepId: z.string().nullable().optional(),
  decidedBy: id.nullable(),
  decision: z.enum(["approve", "reject"]),
  edits: z.unknown(),
  comment: z.string().nullable(),
  createdAt: iso,
});
const JobDetail = z.object({ job: Job, steps: z.array(JobStep), llmCalls: z.array(LlmCall), artifacts: z.array(Artifact), approvals: z.array(Approval).optional() });
const LiveResponse = z.object({
  workers: z.array(z.object({ id: z.string(), queues: z.array(z.string()), codeVersion: z.string(), lastHeartbeat: iso, currentStepId: id.nullable(), stuck: z.boolean().optional() })),
  queues: z.array(z.object({ name: z.string(), queued: z.number(), active: z.number() })),
  running: z.array(Job),
  paused: z.boolean().optional(),
});
const CostsResponse = z.object({
  groupBy: z.enum(["day", "workflow", "model"]),
  totalUsd: z.number(),
  rows: z.array(z.object({ key: z.string(), amountUsd: z.number(), jobs: z.number().optional(), tokensIn: z.number().optional(), tokensOut: z.number().optional() })),
});
const PieceRef = z.object({ artifactId: id, ref: z.string(), jobId: id.nullable(), network: z.string().nullable(), workflowId: z.string(), workflowVersion: z.number().int() });
const Lead = z.object({
  id,
  tenantId: id,
  ref: z.string().nullable(),
  artifactId: id.nullable(),
  channel: z.enum(["whatsapp", "form", "call", "other"]),
  contact: z.string().nullable(),
  notes: z.string().nullable(),
  status: z.enum(["new", "talking", "won", "lost"]),
  valueUsd: z.number().nullable(),
  createdAt: iso,
  piece: PieceRef.nullable().optional(),
});
const Outcome = { clicks: z.number(), leads: z.number(), wonUsd: z.number(), costUsd: z.number() };
const ResultsResponse = z.object({
  pieces: z.array(PieceRef.extend({ ...Outcome, createdAt: iso })),
  versions: z.array(z.object({ workflowId: z.string(), version: z.number().int(), pieces: z.number(), ...Outcome })),
});
const KbProposal = z.object({
  id,
  tenantId: id,
  jobId: id.nullable(),
  source: z.string(),
  content: z.string(),
  reason: z.string().nullable(),
  status: z.enum(["proposed", "confirmed", "rejected"]),
  kbEntryId: z.string().nullable(),
  decidedBy: id.nullable(),
  kind: z.enum(["price", "legal", "general"]).nullable(),
  confirmedAt: z.string().nullable(),
  createdAt: iso.optional(),
});

// ---------- Rows as the database returns them ----------

const at = new Date("2026-12-06T15:00:00Z");
const U = "00000000-0000-4000-8000-000000000001";
const JOB = "00000000-0000-4000-8000-000000000101";
type Row<T extends { $inferSelect: unknown }> = T["$inferSelect"];
const tenantRow: Row<typeof schema.tenants> = { id: TENANT_A, slug: "data-shuffle", name: "Data-Shuffle", settings: { whatsapp: "+507 6000-0000" }, monthlyLimitUsd: null, paused: false, createdAt: at };
const userRow = async (): Promise<Row<typeof schema.users>> => ({ id: U, tenantId: TENANT_A, email: "jose@example.com", passwordHash: await hashPassword("una-clave-larga"), role: "tenant_admin", createdAt: at });
const connRow = { tenantId: TENANT_A, provider: "metricool", scope: "read", expiresAt: null };
const jobRow: Row<typeof schema.jobs> = {
  id: JOB,
  tenantId: TENANT_A,
  workflowId: "social",
  workflowVersion: 1,
  workflowHash: "h",
  input: { tema: "datos" },
  status: "awaiting_approval",
  createdBy: null,
  totalCostUsd: 0.0123,
  error: null,
  createdAt: at,
  updatedAt: at,
};
const stepRow: Row<typeof schema.jobSteps> = { id: "s1", jobId: JOB, position: 0, stepId: "approve", kind: "approval", status: "awaiting_approval", attempt: 1, workerId: null, output: null, error: null, startedAt: at, finishedAt: null };
const llmRow: Row<typeof schema.llmCalls> = {
  id: "c1",
  tenantId: TENANT_A,
  jobId: JOB,
  stepId: "write",
  provider: "google",
  model: "m",
  promptPath: "prompts/escribir.md",
  promptHash: "h",
  tokensIn: null,
  tokensOut: null,
  costUsd: null,
  latencyMs: 1200,
  prompt: "p",
  response: "r",
  createdAt: at,
};
const artRow = { id: "a1", stepId: "images", kind: "image", network: "linkedin", content: { postIndex: 0 }, mediaUrl: "https://x/y.png", externalId: null, status: "pending", ref: "K7M2QX", createdAt: at };
const apprRow: Row<typeof schema.approvals> = { id: "p1", jobStepId: "s1", decidedBy: U, decision: "approve", edits: null, comment: null, createdAt: at };
const workerRow: Row<typeof schema.workers> = { id: "w1", queues: ["llm"], codeVersion: "dev", lastHeartbeat: at, currentStepId: null };
const leadRow: Row<typeof schema.leads> = { id: "l1", tenantId: TENANT_A, ref: "K7M2QX", artifactId: "a1", channel: "whatsapp", contact: null, notes: null, status: "new", valueUsd: null, createdAt: at };
const piece = { artifactId: "a1", ref: "K7M2QX", jobId: JOB, network: "linkedin", workflowId: "social", workflowVersion: 1 };
const proposalRow: Row<typeof schema.kbProposals> = { id: "k1", tenantId: TENANT_A, jobId: null, source: "facts/company.md#x", content: "c", reason: null, status: "proposed", kbEntryId: null, decidedBy: null, kind: null, confirmedAt: null, createdAt: at };

// ---------- The routes ----------

let app: FastifyInstance;
let token: string;
let adminToken: string;

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  const env = makeDeps();
  app = await buildApp({ deps: () => env.deps, jwtSecret: "test-secret-not-real", queueStats: async () => [{ name: "llm", queued: 1, active: 0 }] });
  await app.ready();
  token = app.jwt.sign({ id: U, email: "jose@example.com", role: "tenant_admin", tenantId: TENANT_A });
  adminToken = app.jwt.sign({ id: U, email: "a@example.com", role: "platform_admin", tenantId: null });
});
afterAll(() => app.close());
beforeEach(() => void results.splice(0));

async function get(url: string, queued: unknown[][], auth = token) {
  results.push(...queued);
  const res = await app.inject({ method: "GET", url, headers: { authorization: `Bearer ${auth}` } });
  expect(res.statusCode, res.body).toBe(200);
  expect(results, "every queued query was used").toHaveLength(0);
  return res.json();
}

describe("contract: back responses match the portal's types", () => {
  test("POST /auth/login", async () => {
    results.push([await userRow()]);
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "jose@example.com", password: "una-clave-larga" } });
    expect(res.statusCode, res.body).toBe(200);
    LoginResponse.parse(res.json());
    expect(JSON.stringify(res.json())).not.toContain("passwordHash");
  });

  test("GET /me", async () => {
    Me.parse(await get("/api/me", [[await userRow()], [tenantRow], [connRow]]));
  });

  test("GET /tenants", async () => {
    z.array(Tenant).parse(await get("/api/tenants", [[tenantRow], [connRow]], adminToken));
  });

  test("GET /workflows", async () => {
    const list = z.array(WorkflowSummary).parse(await get(`/api/workflows?tenantId=${TENANT_A}`, [[]]));
    expect(list.map((w) => w.id)).toContain("social-post");
    expect(list.find((w) => w.id === "social-post")?.en?.title).toBe("Social media posts");
  });

  test("GET /jobs/:id", async () => {
    const d = JobDetail.parse(await get(`/api/jobs/${JOB}`, [[jobRow], [stepRow], [llmRow], [artRow], [apprRow]]));
    expect(d.llmCalls[0]).not.toHaveProperty("prompt"); // tenant users never see prompt text
    expect(d.approvals?.[0]?.stepId).toBe("approve");
  });

  test("GET /jobs", async () => {
    z.array(Job).parse(await get("/api/jobs", [[jobRow]]));
  });

  test("GET /live", async () => {
    LiveResponse.parse(await get("/api/live", [[workerRow], [], [jobRow]], adminToken));
  });

  test("GET /costs, by day and by model", async () => {
    CostsResponse.parse(await get("/api/costs?groupBy=day", [[{ key: "2026-12-06", amountUsd: 0.12, jobs: 2 }]]));
    CostsResponse.parse(await get("/api/costs?groupBy=model", [[{ key: "m", amountUsd: 0.1, jobs: 1, tokensIn: 10, tokensOut: 5 }]]));
  });

  test("GET /leads, with and without a piece", async () => {
    const nullPiece = { artifactId: null, ref: null, jobId: null, network: null, workflowId: null, workflowVersion: null };
    z.array(Lead).parse(await get("/api/leads", [[{ lead: leadRow, piece }, { lead: { ...leadRow, ref: null, artifactId: null }, piece: nullPiece }]]));
  });

  test("GET /results", async () => {
    const row = { ...piece, clicks: null, createdAt: at, jobCost: 0.2, leads: 1, wonUsd: 0 };
    const r = ResultsResponse.parse(await get("/api/results", [[row, { ...row, artifactId: "a2", ref: "B" }]]));
    expect(r.versions[0]).toMatchObject({ pieces: 2, costUsd: 0.2, leads: 2 });
  });

  test("GET /kb/proposals", async () => {
    z.array(KbProposal).parse(await get("/api/kb/proposals", [[proposalRow]]));
  });
});
