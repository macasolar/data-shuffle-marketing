// Webhooks: a company registers an https URL and gets a signed POST when a task changes, a plan is ready or a job ends.
// Delivery runs on the "webhook" queue (pg-boss retries 3 times with backoff); 20 failures in a row disable the webhook.
import { createHmac, randomUUID } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { jobs, tenants, webhooks, type WEBHOOK_EVENTS } from "../db/schema.js";
import { armDeadline, parseTargetUrl, safeLookup } from "../connectors/safe-fetch.js";
import { type Queue, WEBHOOK_QUEUE, type WebhookTask } from "../engine/types.js";

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
export const MAX_FAILURES = 20;
const TIMEOUT_MS = 10_000;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const production = () => process.env.NODE_ENV === "production";

/** "sha256=<hex>": HMAC-SHA256 of the exact body bytes with the webhook secret. */
export const sign = (secret: string, body: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

/**
 * The URL a webhook may use, or the reason it may not (Spanish, shown in the portal). https only; outside production
 * http://localhost is also fine. In production a private, loopback or internal address is refused here, and again
 * when the delivery connects (DNS can change), by the same guard the site audit uses.
 */
export function checkWebhookUrl(raw: string, strict = production()): { ok: true; url: URL } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "La dirección no es válida" };
  }
  if (url.username || url.password) return { ok: false, reason: "La dirección no puede llevar usuario ni contraseña" };
  if (!strict && url.protocol === "http:" && LOOPBACK.has(url.hostname)) return { ok: true, url };
  if (url.protocol !== "https:") return { ok: false, reason: "La dirección debe empezar con https://" };
  try {
    if (strict) parseTargetUrl(url.toString());
  } catch {
    return { ok: false, reason: "La dirección apunta a una red interna, no permitida" };
  }
  return { ok: true, url };
}

let queueOf: (() => Queue) | undefined;
/** Where deliveries are queued: the API process and the worker each set it once. */
export const configureWebhooks = (q: () => Queue) => void (queueOf = q);

const enqueue = (webhookId: string, tenantId: string, event: string, data: unknown) =>
  queueOf!().send(WEBHOOK_QUEUE, { webhookId, payload: { id: randomUUID(), event, company_id: tenantId, at: new Date().toISOString(), data } });

/** Queues the event for every active webhook of the company that listens to it. Never throws: a webhook must not break a write. */
export async function emit(tenantId: string, event: WebhookEvent, data: unknown) {
  try {
    if (!queueOf) return;
    const rows = await getDb().select({ id: webhooks.id, events: webhooks.events, disabledAt: webhooks.disabledAt }).from(webhooks).where(eq(webhooks.tenantId, tenantId));
    for (const w of rows) if (!w.disabledAt && w.events.includes(event)) await enqueue(w.id, tenantId, event, data);
  } catch (e) {
    console.error("webhook emit", event, e);
  }
}

/** Sends "ping" to one webhook now (the portal's test button). */
export const ping = (w: { id: string; tenantId: string }) => enqueue(w.id, w.tenantId, "ping", { message: "Test from Data-Shuffle" });

const TERMINAL = ["succeeded", "failed", "cancelled", "over_budget"];
/** Called when a job's status changes: a finished job fires job.finished, and a finished plan also plan.ready. */
export async function onJobStatus(jobId: string, status: string) {
  try {
    if (!TERMINAL.includes(status)) return;
    const [j] = await getDb().select({ tenantId: jobs.tenantId, workflowId: jobs.workflowId }).from(jobs).where(eq(jobs.id, jobId));
    if (!j) return;
    await emit(j.tenantId, "job.finished", { job_id: jobId, workflow: j.workflowId, status });
    if (j.workflowId === "presence-plan" && status === "succeeded") await emit(j.tenantId, "plan.ready", { job_id: jobId });
  } catch (e) {
    console.error("webhook job event", e);
  }
}

/** One POST; resolves with the HTTP status. Redirects are not followed. */
export function post(url: URL, body: string, headers: Record<string, string>, strict = production()): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? https : http).request(url, { method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), "user-agent": "data-shuffle-webhooks", ...headers }, timeout: TIMEOUT_MS, ...(strict ? { lookup: safeLookup } : {}) }, (res) => {
      res.resume();
      res.on("end", () => (disarm(), resolve(res.statusCode ?? 0)));
    });
    const disarm = armDeadline(req, TIMEOUT_MS, reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e) => (disarm(), reject(e)));
    req.end(body);
  });
}

/** The queue handler. Throws on failure so pg-boss retries; counts every failed attempt toward the 20 that disable it. */
export async function deliver(task: WebhookTask) {
  const db = getDb();
  const [w] = await db.select().from(webhooks).where(eq(webhooks.id, task.webhookId));
  if (!w || w.disabledAt) return;
  const [t] = await db.select({ paused: tenants.paused }).from(tenants).where(eq(tenants.id, w.tenantId));
  if (t?.paused) return; // an archived company sends nothing
  const body = JSON.stringify(task.payload);
  let status: number | null = null;
  let error: string;
  try {
    const check = checkWebhookUrl(w.url);
    if (!check.ok) throw new Error(check.reason);
    status = await post(check.url, body, { "x-dsm-signature": sign(w.secret, body), "x-dsm-event": task.payload.event, "x-dsm-delivery": task.payload.id });
    if (status >= 200 && status < 300) {
      await db.update(webhooks).set({ lastDeliveryAt: new Date(), lastStatus: status, failures: 0 }).where(eq(webhooks.id, w.id));
      return;
    }
    error = `HTTP ${status}`;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const failures = w.failures + 1;
  await db
    .update(webhooks)
    .set({ lastDeliveryAt: new Date(), lastStatus: status, failures, ...(failures >= MAX_FAILURES ? { disabledAt: new Date() } : {}) })
    .where(eq(webhooks.id, w.id));
  throw new Error(`webhook ${w.id}: ${error}`);
}
