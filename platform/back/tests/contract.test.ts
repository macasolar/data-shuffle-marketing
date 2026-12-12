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
const role = z.enum(["platform_admin", "tenant_admin", "reviewer", "member"]);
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
const Company = z.object({ id, name: z.string(), role: z.enum(["owner", "editor"]).optional() });
const Me = z.object({ user: User, tenant: Tenant.nullable(), companies: z.array(Company).optional() });
const Member = User.extend({ companies: z.array(Company) });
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
const ChecklistProgress = z.object({
  itemId: z.string(),
  status: z.enum(["pending", "done", "na"]),
  note: z.string().nullable(),
  values: z.record(z.string(), z.string()),
  updatedAt: iso,
  updatedBy: z.string().nullable(),
});
const ChecklistFile = z.object({ id, itemId: z.string(), fieldId: z.string(), name: z.string(), mime: z.string(), size: z.number().int(), createdAt: iso });
const ChecklistResponse = z.object({ context: z.string(), progress: z.array(ChecklistProgress), files: z.array(ChecklistFile) });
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

const limitsOf = (maxCompanies: number | null, maxPeople: number | null, api: boolean) => ({ maxCompanies, maxPeople, api, mcp: api, apiDailyRequests: api ? 1000 : 0, ai: api });
// The row entitlementsOf reads: the plan joined with the user's subscription (status null = no subscription).
const freePlan = { id: "free", name: "Gratis", priceUsd: 0, limits: limitsOf(1, 1, false), status: null, periodEnd: null };
const proPlan = { id: "pro", name: "Pro", priceUsd: 15, limits: limitsOf(3, 6, true), status: "active", periodEnd: null };

// ---------- The routes ----------

let app: FastifyInstance;
let env: ReturnType<typeof makeDeps>;
let token: string;
let adminToken: string;

beforeAll(async () => {
  process.env.NODE_ENV = "test";
  env = makeDeps();
  app = await buildApp({ deps: () => env.deps, jwtSecret: "test-secret-not-real", queueStats: async () => [{ name: "llm", queued: 1, active: 0 }] });
  await app.ready();
  // The member guard looks up the membership first on every request with a member token: answer "still a member".
  const inject = app.inject.bind(app) as (o: { headers?: Record<string, string> }) => unknown;
  app.inject = ((o: { headers?: Record<string, string> }) => {
    const bearer = o.headers?.authorization?.slice(7);
    const p = bearer ? (app.jwt.decode(bearer) as { role?: string; tenantId?: string | null } | null) : null;
    if (p?.role === "member" && p.tenantId) results.unshift([{ tenantId: p.tenantId }]);
    return inject(o);
  }) as unknown as typeof app.inject;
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

  test("POST /auth/signup: a member with no company, a scoped-to-nothing token, no hash in the answer", async () => {
    results.push([{ n: 3 }], [{ ...(await userRow()), role: "member", tenantId: null }]);
    const res = await app.inject({ method: "POST", url: "/api/auth/signup", payload: { email: "Nuevo@Example.com", password: "una-clave-larga", human: true, website: "" } });
    expect(res.statusCode, res.body).toBe(201);
    const body = LoginResponse.parse(res.json());
    expect((app.jwt.decode(body.token) as { role: string; tenantId: string | null })).toMatchObject({ role: "member", tenantId: null });
    expect(JSON.stringify(res.json())).not.toContain("passwordHash");
    const ok = { email: "x@example.com", password: "una-clave-larga", human: true };
    expect((await app.inject({ method: "POST", url: "/api/auth/signup", payload: { ...ok, password: "corta" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/api/auth/signup", payload: { ...ok, human: false } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/api/auth/signup", payload: { ...ok, website: "spam.example" } })).statusCode).toBe(400);
    // full: SIGNUP_MAX_USERS (default 10) member accounts already exist
    results.push([{ n: 10 }]);
    const full = await app.inject({ method: "POST", url: "/api/auth/signup", payload: ok });
    expect(full.statusCode).toBe(403);
    expect(full.json().error.code).toBe("signup_closed");
  });

  test("GET /me", async () => {
    Me.parse(await get("/api/me", [[await userRow()], [tenantRow], [connRow]]));
  });

  test("members: login lands in the first company, /me lists them, create and switch re-scope the token", async () => {
    const memberRow = { ...(await userRow()), role: "member" as const, tenantId: null };
    const company = { id: TENANT_A, name: "Data-Shuffle", role: "owner" as const };
    const scope = (t: string) => (app.jwt.decode(t) as { tenantId: string | null }).tenantId;

    results.push([memberRow], [company]);
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "jose@example.com", password: "una-clave-larga" } });
    expect(login.statusCode, login.body).toBe(200);
    expect(scope(LoginResponse.parse(login.json()).token)).toBe(TENANT_A);

    const member = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: TENANT_A });
    const me = Me.parse(await get("/api/me", [[memberRow], [tenantRow], [connRow], [company]], member));
    expect(me.companies).toEqual([company]);

    results.push([freePlan], [{ n: 0 }], tenantRow as unknown as unknown[]); // plan, owned companies, then the transaction resolves to the new tenant
    const created = await app.inject({ method: "POST", url: "/api/companies", payload: { name: "Panadería Sol" }, headers: { authorization: `Bearer ${member}` } });
    expect(created.statusCode, created.body).toBe(201);
    expect(scope(created.json().token)).toBe(TENANT_A);

    results.push([{ userId: U, tenantId: TENANT_A, createdAt: at }], [tenantRow], [connRow]);
    const sw = await app.inject({ method: "POST", url: `/api/companies/${TENANT_A}/switch`, headers: { authorization: `Bearer ${member}` } });
    expect(sw.statusCode, sw.body).toBe(200);
    expect(scope(sw.json().token)).toBe(TENANT_A);

    const list = (await get("/api/companies", [[company], [
      { tenantId: TENANT_A, itemId: "spf", status: "done", values: { registro: "v=spf1" } },
      { tenantId: TENANT_A, itemId: "perfil-negocio", status: "pending", values: { model: "local", done: "1" } },
    ], [{ tenantId: TENANT_A, n: 2 }]], member)) as { id: string; progress: unknown[]; profile: unknown }[];
    expect(list).toEqual([{ ...company, progress: [{ itemId: "spf", status: "done" }, { itemId: "perfil-negocio", status: "pending" }], profile: { model: "local", done: "1" }, helpRequests: 2 }]);

    results.push([]); // not a member of that company
    const other = await app.inject({ method: "POST", url: `/api/companies/${TENANT_A}/switch`, headers: { authorization: `Bearer ${member}` } });
    expect(other.statusCode).toBe(403);
  });

  test("company team: owner-only management, invites store a hash, accept, signup, last owner, usage", async () => {
    const editor = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: TENANT_A });
    const call = (method: "POST" | "PATCH" | "DELETE" | "GET", url: string, auth: string | null, payload?: object) =>
      app.inject({ method, url: `/api${url}`, payload, headers: auth ? { authorization: `Bearer ${auth}` } : {} });
    const base = `/companies/${TENANT_A}`;
    const invite = { id: JOB, tenantId: TENANT_A, role: "editor", acceptedAt: null, expiresAt: new Date(Date.now() + 86_400_000), name: "Data-Shuffle" };

    // POST /companies as platform admin: token without a company
    results.push(tenantRow as unknown as unknown[]);
    const made = await call("POST", "/companies", adminToken, { name: "Panadería Sol" });
    expect(made.statusCode, made.body).toBe(201);
    expect((app.jwt.decode(made.json().token) as { tenantId: string | null }).tenantId).toBeNull();

    // an editor cannot rename, delete or invite
    for (const [m, u, b] of [["PATCH", base, { name: "Nuevo" }], ["DELETE", base, undefined], ["POST", `${base}/invites`, {}]] as const) {
      results.push([{ role: "editor" }]);
      expect((await call(m, u, editor, b)).statusCode).toBe(403);
    }
    // an owner renames and deletes (memberships, invites, paused in one transaction)
    results.push([{ role: "owner" }], [tenantRow]);
    expect((await call("PATCH", base, editor, { name: "Nuevo" })).json()).toEqual({ id: TENANT_A, name: "Data-Shuffle" });
    results.push([{ role: "owner" }], []);
    expect((await call("DELETE", base, editor)).statusCode).toBe(204);

    // invite create returns the raw token; only its hash is stored
    results.push([{ role: "owner" }], [{ id: U, role: "member" }], [proPlan], [{ n: 1 }], [{ n: 0 }], [{ id: JOB }]);
    const created = await call("POST", `${base}/invites`, editor, {});
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json().token).toMatch(/^[\w-]{32}$/);

    // GET /invites/:token: public, valid and expired
    results.push([invite]);
    expect((await call("GET", "/invites/abcdefghijkl", null)).json()).toEqual({ company: { name: "Data-Shuffle" }, role: "editor", valid: true });
    results.push([{ ...invite, expiresAt: new Date(Date.now() - 1000) }]);
    expect((await call("GET", "/invites/abcdefghijkl", null)).json().valid).toBe(false);
    results.push([]);
    expect((await call("GET", "/invites/abcdefghijkl", null)).statusCode).toBe(404);

    // accept scopes the token to the company; an expired one is 410
    results.push([invite], [{ id: U, role: "member" }], [proPlan], [{ n: 1 }], []);
    const accepted = await call("POST", "/invites/abcdefghijkl/accept", editor);
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect((app.jwt.decode(accepted.json().token) as { tenantId: string }).tenantId).toBe(TENANT_A);
    results.push([{ ...invite, acceptedAt: at }]);
    expect((await call("POST", "/invites/abcdefghijkl/accept", editor)).statusCode).toBe(410);

    // signup creates the member and returns a scoped token
    results.push([invite], [{ id: U, role: "member" }], [proPlan], [{ n: 1 }], [{ ...(await userRow()), role: "member", tenantId: null }]);
    const signup = await call("POST", "/invites/abcdefghijkl/signup", null, { email: "Nuevo@Example.com", password: "una-clave-larga" });
    expect(signup.statusCode, signup.body).toBe(201);
    expect(signup.json().company).toEqual({ id: TENANT_A, name: "Data-Shuffle" });

    // the last owner cannot be removed; a leaving editor can
    results.push([{ userId: U }]);
    expect((await call("DELETE", `${base}/members/${U}`, editor)).statusCode).toBe(409);
    results.push([{ userId: "00000000-0000-4000-8000-000000000002" }], []);
    expect((await call("DELETE", `${base}/members/${U}`, editor)).statusCode).toBe(204);

    // usage
    expect(await get("/api/me/usage", [[{ total: "0.25" }]], editor)).toEqual({ spentUsd: 0.25, limitUsd: 1 });
  });

  test("POST /checklist/scan runs a quick audit and maps it to guide tasks; internal hosts are refused", async () => {
    const seen: unknown[] = [];
    env.deps.audit = {
      collect: async (q) => {
        seen.push(q);
        return [
          { source: "dns.dmarc", data: { present: true, policy: "none" } },
          {
            source: "site.pages",
            data: {
              pages: [{ url: "https://laespiga.example/", kind: "home", title: "La Espiga", description: "", headings: [], text: "Pan" }],
              social: { instagram: { url: "https://instagram.com/laespiga", handle: "laespiga" } },
              emails: ["hola@laespiga.example"],
              phones: [],
              whatsapp: [],
            },
          },
        ];
      },
    };
    const auth = { authorization: `Bearer ${token}` };
    results.push([]); // the transaction that replaces the stored pages
    const res = await app.inject({ method: "POST", url: "/api/checklist/scan", payload: { tenantId: TENANT_A, url: "laespiga.example" }, headers: auth });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      url: "https://laespiga.example/",
      checks: { dmarc: { ok: true } },
      social: ["https://instagram.com/laespiga"],
      found: { emails: ["hola@laespiga.example"], pages: [{ url: "https://laespiga.example/", kind: "home", title: "La Espiga" }] },
    });
    expect(JSON.stringify(res.json())).not.toContain('"text"');
    expect(seen[0]).toMatchObject({ quick: true, crawl: true, target: { site: "https://laespiga.example/" } });
    const bad = await app.inject({ method: "POST", url: "/api/checklist/scan", payload: { tenantId: TENANT_A, url: "http://10.0.0.1/" }, headers: auth });
    expect(bad.statusCode).toBe(400);
  });

  test("POST /checklist/plan starts a presence-plan job with the website and document text added server-side", async () => {
    // The real, released workflow: the job input must pass its fields.
    const { loadVersion } = await import("../src/workflows/loader.js");
    const real = new URL("../../workflows", import.meta.url).pathname;
    env.deps.workflowsDir = real;
    env.deps.loadWorkflow = (id, v) => loadVersion(real, id, v);
    results.push(
      [{ id: U, role: "member" }],
      [proPlan],
      [{ tenantId: TENANT_A, url: "https://laespiga.example/", kind: "home", title: "La Espiga", description: "Pan de masa madre", headings: ["Horario"], text: "Abrimos a las 6." }],
      [{ name: "menu.pdf", text: "Pan integral 2.50" }],
    );
    const res = await app.inject({
      method: "POST",
      url: "/api/checklist/plan",
      payload: { tenantId: TENANT_A, perfil: "Perfil del negocio:\nlocal", tareas: "spf | Correo | SPF | essential | 1 | pending" },
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode, res.body).toBe(201);
    const job = res.json();
    expect(job).toMatchObject({ workflowId: "presence-plan", workflowVersion: 1 });
    expect(job.input.sitio).toBe("## La Espiga (https://laespiga.example/)\nPan de masa madre\n- Horario\nAbrimos a las 6.");
    expect(job.input.documentos).toBe("## menu.pdf\nPan integral 2.50");
  });

  test("AI is a paid feature: a free member gets 402 plan_limit starting a job or the plan", async () => {
    const member = app.jwt.sign({ id: U, email: "m@example.com", role: "member", tenantId: TENANT_A });
    results.push([{ id: U, role: "member" }], [freePlan]);
    const job = await app.inject({ method: "POST", url: "/api/jobs", payload: { tenantId: TENANT_A, workflowId: "presence-task", input: {} }, headers: { authorization: `Bearer ${member}` } });
    expect(job.statusCode, job.body).toBe(402);
    expect(job.json()).toMatchObject({ error: { code: "plan_limit" } });
    expect(job.body).toContain("no incluye la IA");
    results.push([{ id: U, role: "member" }], [freePlan]);
    const plan = await app.inject({ method: "POST", url: "/api/checklist/plan", payload: { tenantId: TENANT_A, perfil: "p", tareas: "t" }, headers: { authorization: `Bearer ${member}` } });
    expect(plan.statusCode, plan.body).toBe(402);
  });

  test("AI follows the company owner's plan: an editor is told it is the company's plan", async () => {
    const member = app.jwt.sign({ id: U, email: "m@example.com", role: "member", tenantId: TENANT_A });
    results.push([{ id: "00000000-0000-4000-8000-0000000000aa", role: "member" }], [freePlan]);
    const job = await app.inject({ method: "POST", url: "/api/jobs", payload: { tenantId: TENANT_A, workflowId: "presence-task", input: {} }, headers: { authorization: `Bearer ${member}` } });
    expect(job.statusCode, job.body).toBe(402);
    expect(job.body).toContain("El plan de esta empresa");
  });

  test("POST /checklist/help and GET /admin/help-requests", async () => {
    results.push([]);
    const res = await app.inject({ method: "POST", url: "/api/checklist/help", payload: { tenantId: TENANT_A, itemId: "dmarc", note: "no sé hacerlo" }, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode, res.body).toBe(204);
    const list = await get("/api/admin/help-requests", [[{ id: "h1", itemId: "dmarc", note: null, createdAt: at, company: "Acme", email: "a@x.com" }]], adminToken);
    z.array(z.object({ id, itemId: z.string(), note: z.string().nullable(), createdAt: iso, company: z.string(), email: z.string().nullable() })).parse(list);
  });

  test("GET and POST /admin/members", async () => {
    const memberRow = { ...(await userRow()), role: "member" as const, tenantId: null };
    const list = z.array(Member.extend({ planId: z.string() })).parse(await get("/api/admin/members", [[memberRow], [{ userId: U, id: TENANT_A, name: "Data-Shuffle" }], [{ userId: U, planId: "pro" }]], adminToken));
    expect(list[0]!.companies).toHaveLength(1);
    expect(list[0]!.planId).toBe("pro");
    results.push([memberRow]);
    const res = await app.inject({ method: "POST", url: "/api/admin/members", payload: { email: "Ana@Example.com", password: "una-clave-larga" }, headers: { authorization: `Bearer ${adminToken}` } });
    expect(res.statusCode, res.body).toBe(201);
    Member.parse(res.json());
    expect(JSON.stringify(res.json())).not.toContain("passwordHash");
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

  test("GET /checklist and PUT /checklist/:itemId", async () => {
    const fileRow = { id: "0b5f3c1e-8d2a-4c47-9a39-3f1f2a7c9e11", itemId: "logo-variantes", fieldId: "square-symbol", name: "logo.png", mime: "image/png", size: 3, createdAt: at };
    const row = { itemId: "dominio-propio", status: "done", note: null, values: { domain: "acme.com" }, updatedAt: at, updatedBy: "jose@example.com" };
    const r = ChecklistResponse.parse(await get(`/api/checklist?tenantId=${TENANT_A}`, [[{ settings: { businessContext: "Ferretería en David" } }], [row], [fileRow]]));
    expect(r.context).toBe("Ferretería en David");
    expect(ChecklistResponse.parse(await get(`/api/checklist?tenantId=${TENANT_A}`, [[{ settings: {} }], [], []])).context).toBe("");
    results.push([{ id: TENANT_A }]);
    const ctx = await app.inject({ method: "PUT", url: "/api/checklist/context", headers: { authorization: `Bearer ${token}` }, payload: { tenantId: TENANT_A, context: "  hola  " } });
    expect(ctx.statusCode, ctx.body).toBe(200);
    expect(ctx.json()).toEqual({ context: "hola" });
    results.push([{ itemId: "ga4-propiedad", status: "na", note: "G-123", values: {}, updatedAt: at }]);
    const res = await app.inject({
      method: "PUT",
      url: "/api/checklist/ga4-propiedad",
      headers: { authorization: `Bearer ${token}` },
      payload: { tenantId: TENANT_A, status: "na", note: "G-123" },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(ChecklistProgress.parse(res.json()).updatedBy).toBe("jose@example.com");
    // Saving only the data keeps the status; a field id outside the kebab-case shape is refused.
    results.push([{ itemId: "nap-canonico", status: "pending", note: null, values: { "main-phone": "+1 555" }, updatedAt: at }]);
    const put = (values: Record<string, string>) =>
      app.inject({ method: "PUT", url: "/api/checklist/nap-canonico", headers: { authorization: `Bearer ${token}` }, payload: { tenantId: TENANT_A, values } });
    const saved = await put({ "main-phone": " +1 555 ", "exact-public-name": "  " });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(ChecklistProgress.parse(saved.json()).values).toEqual({ "main-phone": "+1 555" });
    expect((await put({ "Bad Id": "x" })).statusCode).toBe(400);
  });

  test("checklist files: upload to disk, read back with safe headers, delete; other types refused", async () => {
    const { mkdtemp, readdir } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { config } = await import("../src/config.js");
    const dir = await mkdtemp(`${tmpdir()}/dsm-uploads-`);
    config.UPLOADS_DIR = dir;
    const auth = { authorization: `Bearer ${token}` };
    const bytes = Buffer.from("<svg/>");
    results.push([{ id: "f1", itemId: "logo-variantes", fieldId: "square-symbol", name: "Logo Final.svg", mime: "image/svg+xml", size: 6, createdAt: at }]);
    const up = await app.inject({
      method: "POST",
      url: `/api/checklist/logo-variantes/files/square-symbol?tenantId=${TENANT_A}&name=${encodeURIComponent("Logo Final.svg")}`,
      headers: { ...auth, "content-type": "image/svg+xml" },
      payload: bytes,
    });
    expect(up.statusCode, up.body).toBe(201);
    const stored = await readdir(`${dir}/${TENANT_A}/logo-variantes/square-symbol`);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatch(/^[0-9a-f-]{36}-logo-final\.svg$/);

    results.push([{ id: "f1", tenantId: TENANT_A, path: `${TENANT_A}/logo-variantes/square-symbol/${stored[0]}`, name: "Logo Final.svg", mime: "image/svg+xml" }]);
    const down = await app.inject({ method: "GET", url: "/api/checklist/files/0b5f3c1e-8d2a-4c47-9a39-3f1f2a7c9e11?download=1", headers: auth });
    expect(down.statusCode).toBe(200);
    expect(down.rawPayload.equals(bytes)).toBe(true);
    expect(down.headers["content-disposition"]).toContain("attachment");
    expect(down.headers["content-security-policy"]).toContain("sandbox");

    results.push([{ id: "f1", tenantId: TENANT_A, path: `${TENANT_A}/logo-variantes/square-symbol/${stored[0]}` }], []);
    const del = await app.inject({ method: "DELETE", url: "/api/checklist/files/0b5f3c1e-8d2a-4c47-9a39-3f1f2a7c9e11", headers: auth });
    expect(del.statusCode).toBe(204);
    expect(await readdir(`${dir}/${TENANT_A}/logo-variantes/square-symbol`)).toHaveLength(0);

    const exe = await app.inject({
      method: "POST",
      url: `/api/checklist/logo-variantes/files/square-symbol?tenantId=${TENANT_A}&name=x.exe`,
      headers: { ...auth, "content-type": "application/x-msdownload" },
      payload: Buffer.from("MZ"),
    });
    expect(exe.statusCode).toBe(415);

    // Documents are accepted with their text read at upload; text/plain arrives as bytes, not as a string body.
    results.push([{ id: "f3", itemId: "perfil-negocio", fieldId: "documentos", name: "notas.txt", mime: "text/plain", size: 5, createdAt: at, chars: 5 }]);
    const txt = await app.inject({
      method: "POST",
      url: `/api/checklist/perfil-negocio/files/documentos?tenantId=${TENANT_A}&name=notas.txt`,
      headers: { ...auth, "content-type": "text/plain; charset=utf-8" },
      payload: Buffer.from("Hola."),
    });
    expect(txt.statusCode, txt.body).toBe(201);
    expect(txt.json()).toMatchObject({ chars: 5 });
    const doc = await app.inject({
      method: "POST",
      url: `/api/checklist/perfil-negocio/files/documentos?tenantId=${TENANT_A}&name=viejo.doc`,
      headers: { ...auth, "content-type": "application/msword" },
      payload: Buffer.from("x"),
    });
    expect(doc.statusCode).toBe(415);

    // Another tenant's file: the row says tenant B, so a tenant A user gets 403 and the bytes are never read.
    results.push([{ id: "f2", tenantId: "6f1c2a52-0000-4000-8000-000000000b0b", path: "x", name: "x", mime: "image/png" }]);
    const other = await app.inject({ method: "GET", url: "/api/checklist/files/0b5f3c1e-8d2a-4c47-9a39-3f1f2a7c9e11", headers: auth });
    expect(other.statusCode).toBe(403);
    const otherUp = await app.inject({
      method: "POST",
      url: `/api/checklist/logo-variantes/files/square-symbol?tenantId=6f1c2a52-0000-4000-8000-000000000b0b&name=x.png`,
      headers: { ...auth, "content-type": "image/png" },
      payload: Buffer.from("x"),
    });
    expect(otherUp.statusCode).toBe(403);
  });

  test("GET /results", async () => {
    const row = { ...piece, clicks: null, createdAt: at, jobCost: 0.2, leads: 1, wonUsd: 0 };
    const r = ResultsResponse.parse(await get("/api/results", [[row, { ...row, artifactId: "a2", ref: "B" }]]));
    expect(r.versions[0]).toMatchObject({ pieces: 2, costUsd: 0.2, leads: 2 });
  });

  test("GET /kb/proposals", async () => {
    z.array(KbProposal).parse(await get("/api/kb/proposals", [[proposalRow]]));
  });

  test("plans: GET /plans, GET /me/plan, admin sets a plan", async () => {
    const rows = [{ id: "free", name: "Gratis", priceUsd: 0, limits: limitsOf(1, 1, false), sort: 0 }];
    expect(await get("/api/plans", [rows], adminToken)).toEqual(rows);
    const member = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: TENANT_A });
    const plan = await get("/api/me/plan", [[freePlan], [{ n: 1 }], [{ total: "0.25" }]], member);
    expect(plan).toEqual({ planId: "free", planName: "Gratis", priceUsd: 0, status: "active", unlimited: false, limits: limitsOf(1, 1, false), usage: { companies: 1, aiSpentUsd: 0.25, aiLimitUsd: 1 } });
    const put = (planId: string) => app.inject({ method: "PUT", url: `/api/admin/members/${U}/plan`, payload: { planId }, headers: { authorization: `Bearer ${adminToken}` } });
    results.push([{ id: "pro" }], [{ id: U }], []);
    const ok = await put("pro");
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toEqual({ userId: U, planId: "pro" });
    results.push([], [{ id: U }]);
    expect((await put("nope")).statusCode).toBe(404);
  });

  test("plan limits: a free member cannot create a second company or invite; 402 plan_limit", async () => {
    const owner = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: TENANT_A });
    results.push([freePlan], [{ n: 1 }]);
    const co = await app.inject({ method: "POST", url: "/api/companies", payload: { name: "Otra" }, headers: { authorization: `Bearer ${owner}` } });
    expect(co.statusCode).toBe(402);
    expect(co.json().error).toMatchObject({ code: "plan_limit", message: expect.stringContaining("Gratis") });
    results.splice(0);
    results.push([{ role: "owner" }], [{ id: U, role: "member" }], [freePlan], [{ n: 1 }], [{ n: 0 }]);
    const inv = await app.inject({ method: "POST", url: `/api/companies/${TENANT_A}/invites`, payload: {}, headers: { authorization: `Bearer ${owner}` } });
    expect(inv.statusCode, inv.body).toBe(402);
    expect(inv.json().error.code).toBe("plan_limit");
  });

  test("API keys: created on a plan with api (hash stored, secret shown once), 402 on free, revoke", async () => {
    const member = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: TENANT_A });
    const auth = { authorization: `Bearer ${member}` };
    const stored = { id: JOB, name: "CI", prefix: "dsk_live_abc", keyHash: "x", scopes: ["read", "write"], companyIds: [TENANT_A], lastUsedAt: null, expiresAt: null, revokedAt: null, createdAt: at };
    results.push([proPlan], [{ id: TENANT_A }], [{ n: 0 }], [stored]);
    const res = await app.inject({ method: "POST", url: "/api/api-keys", payload: { name: "CI", scopes: ["write"], companyIds: [TENANT_A] }, headers: auth });
    expect(res.statusCode, res.body).toBe(201);
    const { key, secret } = res.json();
    expect(secret).toMatch(/^dsk_live_/);
    expect(key).not.toHaveProperty("keyHash");
    expect(key.scopes).toEqual(["read", "write"]);
    const { hashKey } = await import("../src/billing/api-keys.js");
    expect(hashKey(secret)).not.toBe(secret);
    expect(hashKey(secret)).toMatch(/^[0-9a-f]{64}$/);
    // a company the caller is not a member of
    results.push([proPlan], []);
    expect((await app.inject({ method: "POST", url: "/api/api-keys", payload: { name: "CI", scopes: ["read"], companyIds: [TENANT_A] }, headers: auth })).statusCode).toBe(403);
    // free plan
    results.push([freePlan]);
    const free = await app.inject({ method: "POST", url: "/api/api-keys", payload: { name: "CI", scopes: ["read"] }, headers: auth });
    expect(free.statusCode).toBe(402);
    expect(free.json().error.code).toBe("plan_limit");
    // list and revoke
    expect(((await get("/api/api-keys", [[proPlan], [stored]], member)) as unknown[]).length).toBe(1);
    results.push([{ id: JOB }]);
    expect((await app.inject({ method: "DELETE", url: `/api/api-keys/${JOB}`, headers: auth })).statusCode).toBe(204);
    results.push([]);
    expect((await app.inject({ method: "DELETE", url: `/api/api-keys/${JOB}`, headers: auth })).statusCode).toBe(404);
  });
});
