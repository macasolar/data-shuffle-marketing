// Webhooks: the portal routes, the URL guard, signed delivery to a real local listener, retries/disable, and the events.
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const results: unknown[][] = [];
const inserts: Record<string, unknown>[][] = [];
const updates: Record<string, unknown>[] = [];
const chain: object = new Proxy(function () {}, {
  get: (_t, prop) =>
    prop === "then"
      ? (ok: (v: unknown) => void, fail: (e: unknown) => void) => {
          const next = results.shift();
          return next ? ok(next) : fail(new Error("no queued result for this query"));
        }
      : prop === "transaction"
        ? (fn: (tx: object) => unknown) => fn(chain)
        : prop === "values"
          ? (v: Record<string, unknown> | Record<string, unknown>[]) => (inserts.push(Array.isArray(v) ? v : [v]), chain)
          : prop === "set"
            ? (v: Record<string, unknown>) => (updates.push(v), chain)
            : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));

const { buildApp } = await import("../src/app.js");
const { checkWebhookUrl, deliver, emit, onJobStatus, sign, MAX_FAILURES } = await import("../src/webhooks/webhooks.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const WH = "00000000-0000-4000-8000-0000000000e1";
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true };
const pro = { id: "pro", name: "Pro", priceUsd: 15, limits, status: "active", periodEnd: null };
const free = { ...pro, id: "free", name: "Gratis", limits: { ...limits, api: false } };
const stored = { id: WH, tenantId: TENANT_A, url: "https://example.com/hook", events: ["task.updated"], secret: "whsec_abc", createdBy: U, createdAt: new Date("2026-12-12T10:00:00Z"), disabledAt: null, lastDeliveryAt: null, lastStatus: null, failures: 0 };

let app: FastifyInstance;
let member: string;
let queue: ReturnType<typeof makeDeps>["queue"];
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  const d = makeDeps();
  queue = d.queue;
  app = await buildApp({ deps: () => d.deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
  member = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: null });
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  inserts.splice(0);
  updates.splice(0);
  queue.sent.splice(0);
});

const portal = (method: "GET" | "POST" | "DELETE", url: string, queued: unknown[][], payload?: object) => {
  results.push(...queued);
  return app.inject({ method, url: `/api${url}`, payload, headers: { authorization: `Bearer ${member}` } });
};
const sent = () => queue.sent.filter((s) => s.queue === "webhook").map((s) => s.task as unknown as { webhookId: string; payload: { event: string; company_id: string; data: Record<string, unknown> } });

describe("portal routes", () => {
  test("create returns the secret once (whsec_), stores it to sign, and never lists it", async () => {
    const res = await portal("POST", `/companies/${TENANT_A}/webhooks`, [[{ role: "editor" }], [{ id: U, role: "member" }], [pro], [{ n: 0 }], [stored]], { url: "https://example.com/hook", events: ["task.updated", "task.updated"] });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().secret).toMatch(/^whsec_[\w-]{20,}$/);
    expect(res.json().webhook).toEqual(expect.objectContaining({ id: WH, url: "https://example.com/hook", events: ["task.updated"], failures: 0, lastStatus: null }));
    expect(res.json().webhook).not.toHaveProperty("secret");
    expect(inserts.flat()[0]).toMatchObject({ tenantId: TENANT_A, createdBy: U, events: ["task.updated"], secret: res.json().secret });
    const list = await portal("GET", `/companies/${TENANT_A}/webhooks`, [[{ role: "owner" }], [stored]]);
    expect(list.json()).toEqual([expect.objectContaining({ id: WH, createdAt: expect.any(String), lastDeliveryAt: null, disabledAt: null })]);
    expect(JSON.stringify(list.json())).not.toContain("whsec_");
  });

  test("a plan without the API is 402, a bad URL 400 invalid_url, the 11th webhook 409, a stranger 403", async () => {
    const body = { url: "https://example.com/hook", events: ["job.finished"] };
    expect((await portal("POST", `/companies/${TENANT_A}/webhooks`, [[{ role: "owner" }], [{ id: U, role: "member" }], [free]], body)).statusCode).toBe(402);
    const http = await portal("POST", `/companies/${TENANT_A}/webhooks`, [[{ role: "owner" }], [{ id: U, role: "member" }], [pro]], { ...body, url: "http://example.com/hook" });
    expect(http.statusCode).toBe(400);
    expect(http.json().error.code).toBe("invalid_url");
    const many = await portal("POST", `/companies/${TENANT_A}/webhooks`, [[{ role: "owner" }], [{ id: U, role: "member" }], [pro], [{ n: 10 }]], body);
    expect(many.statusCode).toBe(409);
    expect((await portal("POST", `/companies/${TENANT_A}/webhooks`, [[]], body)).statusCode).toBe(403);
    expect((await portal("POST", `/companies/${TENANT_A}/webhooks`, [[{ role: "owner" }]], { ...body, events: ["nope"] })).statusCode).toBe(400);
  });

  test("delete is 204 (404 for an unknown one); test queues a ping", async () => {
    expect((await portal("DELETE", `/companies/${TENANT_A}/webhooks/${WH}`, [[{ role: "owner" }], [{ id: WH }]])).statusCode).toBe(204);
    expect((await portal("DELETE", `/companies/${TENANT_A}/webhooks/${WH}`, [[{ role: "owner" }], []])).statusCode).toBe(404);
    const t = await portal("POST", `/companies/${TENANT_A}/webhooks/${WH}/test`, [[{ role: "editor" }], [{ id: WH, tenantId: TENANT_A }]]);
    expect(t.statusCode, t.body).toBe(204);
    expect(sent()).toEqual([expect.objectContaining({ webhookId: WH, payload: expect.objectContaining({ event: "ping", company_id: TENANT_A }) })]);
  });
});

describe("URL guard (SSRF)", () => {
  test("https only; http://localhost only outside production; private and loopback addresses refused in production", () => {
    expect(checkWebhookUrl("https://example.com/hook", true).ok).toBe(true);
    expect(checkWebhookUrl("http://example.com/hook", false).ok).toBe(false);
    expect(checkWebhookUrl("ftp://example.com", false).ok).toBe(false);
    expect(checkWebhookUrl("https://user:pw@example.com/", false).ok).toBe(false);
    expect(checkWebhookUrl("http://localhost:3000/h", false).ok).toBe(true);
    expect(checkWebhookUrl("http://127.0.0.1:3000/h", false).ok).toBe(true);
    for (const u of ["http://localhost:3000/h", "https://localhost/h", "https://127.0.0.1/h", "https://10.0.0.5/h", "https://192.168.1.2/h", "https://169.254.169.254/latest", "https://[::1]/h", "https://intranet/h", "https://db.internal/h"]) {
      expect(checkWebhookUrl(u, true).ok, u).toBe(false);
    }
  });

  test("a stored private URL is not called in production: the delivery fails and counts", async () => {
    process.env.NODE_ENV = "production";
    try {
      results.push([{ ...stored, url: "https://10.0.0.5/hook" }], [{ paused: false }], []);
      await expect(deliver({ webhookId: WH, payload: { id: "e1", event: "ping", company_id: TENANT_A, at: "now", data: {} } })).rejects.toThrow(/interna/);
      expect(updates.at(-1)).toMatchObject({ failures: 1, lastStatus: null });
    } finally {
      process.env.NODE_ENV = "test";
    }
  });
});

describe("delivery", () => {
  let server: Server;
  let status = 200;
  let got: { headers: Record<string, string | string[] | undefined>; body: string }[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        got.push({ headers: req.headers, body });
        res.statusCode = status;
        res.end("ok");
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  });
  afterAll(() => void server.close());
  beforeEach(() => {
    got = [];
    status = 200;
  });
  const url = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  const task = { webhookId: WH, payload: { id: "evt-1", event: "task.updated", company_id: TENANT_A, at: "2026-12-12T10:00:00.000Z", data: { task: "business-nap" } } };

  test("POSTs the JSON with X-DSM-Signature = sha256 HMAC of the exact body, and resets the failure count", async () => {
    results.push([{ ...stored, url: url(), secret: "whsec_topsecret", failures: 3 }], [{ paused: false }], []);
    await deliver(task);
    expect(got).toHaveLength(1);
    const g = got[0]!;
    expect(JSON.parse(g.body)).toEqual(task.payload);
    expect(g.headers["x-dsm-signature"]).toBe(`sha256=${createHmac("sha256", "whsec_topsecret").update(g.body).digest("hex")}`);
    expect(g.headers["x-dsm-signature"]).toBe(sign("whsec_topsecret", g.body));
    expect(g.headers["x-dsm-event"]).toBe("task.updated");
    expect(g.headers["content-type"]).toBe("application/json");
    expect(updates.at(-1)).toMatchObject({ lastStatus: 200, failures: 0 });
  });

  test("a non-2xx answer throws (pg-boss retries) and counts; the 20th failure in a row disables the webhook", async () => {
    status = 500;
    results.push([{ ...stored, url: url(), failures: 2 }], [{ paused: false }], []);
    await expect(deliver(task)).rejects.toThrow(/HTTP 500/);
    expect(updates.at(-1)).toMatchObject({ lastStatus: 500, failures: 3 });
    expect(updates.at(-1)).not.toHaveProperty("disabledAt");
    results.push([{ ...stored, url: url(), failures: MAX_FAILURES - 1 }], [{ paused: false }], []);
    await expect(deliver(task)).rejects.toThrow();
    expect(updates.at(-1)).toMatchObject({ failures: MAX_FAILURES, disabledAt: expect.any(Date) });
  });

  test("a disabled webhook and a webhook of an archived company send nothing", async () => {
    results.push([{ ...stored, url: url(), disabledAt: new Date() }]);
    await deliver(task);
    results.push([{ ...stored, url: url() }], [{ paused: true }]);
    await deliver(task);
    expect(got).toHaveLength(0);
  });
});

describe("events", () => {
  test("emit queues one delivery per active webhook that listens to the event", async () => {
    results.push([{ id: "w1", events: ["task.updated"], disabledAt: null }, { id: "w2", events: ["plan.ready"], disabledAt: null }, { id: "w3", events: ["task.updated"], disabledAt: new Date() }]);
    await emit(TENANT_A, "task.updated", { task: "x" });
    expect(sent()).toEqual([expect.objectContaining({ webhookId: "w1", payload: expect.objectContaining({ event: "task.updated", company_id: TENANT_A, data: { task: "x" }, id: expect.any(String), at: expect.any(String) }) })]);
  });

  test("a write through the API enqueues task.updated with the changes (and an unchanged write does not)", async () => {
    const q = (row: object) => [[{ key: { id: KEY, name: "CI", tenantId: TENANT_A, scopes: ["read", "write"], revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } }], [{ id: U, role: "member" }], [pro], [{ requests: 1 }], [], [{ id: TENANT_A, name: "Luz", role: "owner" }], [row]];
    const row = { itemId: "business-nap", status: "pending", note: null, values: {} };
    results.push(...q(row), [], [], [{ id: WH, events: ["task.updated"], disabledAt: null }], [{ id: TENANT_A, name: "Luz", role: "owner" }], [row], []);
    const res = await app.inject({ method: "PATCH", url: `/api/v1/companies/${TENANT_A}/tasks/business-nap`, payload: { status: "done" }, headers: { authorization: "Bearer dsk_live_test-secret" } });
    expect(res.statusCode, res.body).toBe(200);
    expect(sent()).toEqual([expect.objectContaining({ webhookId: WH, payload: expect.objectContaining({ event: "task.updated", data: expect.objectContaining({ task: "business-nap", source: "api", changes: [{ kind: "status", field: null, old: "pending", new: "done" }] }) }) })]);
    queue.sent.splice(0);
    results.push(...q(row), [{ id: TENANT_A, name: "Luz", role: "owner" }], [row], []);
    await app.inject({ method: "PATCH", url: `/api/v1/companies/${TENANT_A}/tasks/business-nap`, payload: { status: "pending" }, headers: { authorization: "Bearer dsk_live_test-secret" } });
    expect(sent()).toEqual([]);
  });

  test("a finished job fires job.finished; a finished plan also plan.ready; a running job nothing", async () => {
    const hook = [{ id: "w1", events: ["job.finished", "plan.ready"], disabledAt: null }];
    results.push([{ tenantId: TENANT_A, workflowId: "presence-plan" }], hook, hook);
    await onJobStatus("j1", "succeeded");
    expect(sent().map((s) => s.payload.event)).toEqual(["job.finished", "plan.ready"]);
    expect(sent()[0]!.payload.data).toEqual({ job_id: "j1", workflow: "presence-plan", status: "succeeded" });
    queue.sent.splice(0);
    await onJobStatus("j2", "running");
    expect(sent()).toEqual([]);
  });
});
