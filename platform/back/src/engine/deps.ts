// The production dependency container: each connector is real when its configuration is set, else the
// throwing stub, so a process starts without every secret and fails only the step that needs the missing one.
import { config } from "../config.js";
import { createAuditSources } from "../connectors/audit/sources.js";
import { createKnowledgeBase } from "../connectors/kb/index.js";
import { createMetricoolClient } from "../connectors/metricool/client.js";
import { createTokenCipher } from "../connectors/metricool/crypto.js";
import { createMetricoolOAuth, type MetricoolAuth } from "../connectors/metricool/oauth.js";
import { pgConnectionStore } from "../connectors/metricool/store.js";
import { safeFetchText } from "../connectors/safe-fetch.js";
import { githubSiteFor } from "../connectors/site/github.js";
import { stubImageGenerator, stubKnowledgeBase, stubMediaStore, stubMetricool, stubRenderer } from "../connectors/stubs.js";
import type { AuditDatum, AuditTarget, MetricoolClient } from "../connectors/types.js";
import { getDb } from "../db/client.js";
import { createGeminiClient } from "../llm/gemini.js";
import { gcsMediaStore } from "../media/gcs.js";
import { createGeminiImageGenerator } from "../render/image-generator.js";
import { configureWebhooks } from "../webhooks/webhooks.js";
import { loadVersion } from "../workflows/loader.js";
import { panamaToday } from "../workflows/template.js";
import { createPgStore } from "./pg-store.js";
import type { Deps, LlmClient, Queue, Store } from "./types.js";

const noLlm: LlmClient = { generate: () => Promise.reject(new Error("GEMINI_API_KEY is not set")) };

let auth: MetricoolAuth | undefined;
/** Metricool OAuth (start, finish, tokens), or undefined without TOKEN_KEY. One per process. */
export function metricoolAuth(): MetricoolAuth | undefined {
  if (!config.TOKEN_KEY) return undefined;
  return (auth ??= createMetricoolOAuth({ store: pgConnectionStore(getDb()), cipher: createTokenCipher(config.TOKEN_KEY) }));
}

/** Metricool client for a tenant and scope. Reviewer emails (review mode) come from settings.metricool.reviewers. */
function metricoolFor(store: Store) {
  return (tenantId: string, scope: "read" | "write"): MetricoolClient => {
    const a = metricoolAuth();
    if (!a) return stubMetricool();
    return createMetricoolClient({
      scope,
      token: (s) => a.accessToken(tenantId, s),
      reviewers: async () => (await store.getTenant(tenantId))?.settings.metricool?.reviewers,
    });
  };
}

const ownHosts = (s: { siteUrl?: string; domains?: string[] }) =>
  new Set([...(s.domains ?? []), ...(s.siteUrl ? [new URL(s.siteUrl).hostname] : [])].map((h) => h.toLowerCase().replace(/^www\./, "")));

/**
 * Business Profile data for the audit, from the tenant's own Metricool brand. Only when the audited site is
 * one of the tenant's own domains (a prospect's audit must not get the tenant's numbers) and Metricool is connected.
 */
function businessProfileFor(store: Store, metricool: Deps["metricool"], now: () => Date) {
  return async ({ tenantId, target }: { tenantId: string; target: AuditTarget }): Promise<AuditDatum[]> => {
    const tenant = await store.getTenant(tenantId);
    const brandId = tenant?.settings.metricool?.brandId;
    if (!tenant || !brandId || !ownHosts(tenant.settings).has(new URL(target.site).hostname.replace(/^www\./, ""))) return [];
    const a = metricoolAuth();
    if (!a || !(await pgConnectionStore(getDb()).get(tenantId, "read"))?.tokenEnc) return [];
    const to = panamaToday(now());
    const from = panamaToday(new Date(now().getTime() - 90 * 86_400_000));
    const keywords = await metricool(tenantId, "read").getGbpSearchKeywords({ brandId, from, to });
    return [{ source: "gbp.metricool", data: { from, to, searchKeywords: keywords } }];
  };
}

export function createDeps(queue: Queue, overrides: Partial<Deps> = {}): Deps {
  configureWebhooks(() => queue);
  const store = overrides.store ?? createPgStore(getDb());
  const now = overrides.now ?? (() => new Date());
  const metricool = overrides.metricool ?? metricoolFor(store);
  return {
    store,
    queue,
    llm: config.GEMINI_API_KEY ? createGeminiClient(config.GEMINI_API_KEY) : noLlm,
    kb: config.KB_MCP_URL && config.KB_API_KEY ? createKnowledgeBase({ url: config.KB_MCP_URL, apiKey: config.KB_API_KEY }) : stubKnowledgeBase,
    metricool,
    site: githubSiteFor((id) => store.getTenant(id)),
    media: config.GCS_BUCKET ? gcsMediaStore(config.GCS_BUCKET) : stubMediaStore,
    // The Chromium renderer lives only in the renderer process (renderer.ts passes it in); elsewhere it throws.
    renderer: stubRenderer,
    images: config.GEMINI_API_KEY ? createGeminiImageGenerator(config.GEMINI_API_KEY) : stubImageGenerator,
    audit: createAuditSources({
      fetchRaw: (u, o) => safeFetchText(u, { ...o, raw: true }),
      pagespeedKey: config.PAGESPEED_API_KEY,
      businessProfile: businessProfileFor(store, metricool, now),
      now,
    }),
    workflowsDir: config.WORKFLOWS_DIR,
    loadWorkflow: (id, version) => loadVersion(config.WORKFLOWS_DIR, id, version),
    now,
    limits: {
      maxRunningJobsPerTenant: config.MAX_RUNNING_JOBS_PER_TENANT,
      overBudgetFactor: config.OVER_BUDGET_FACTOR,
      memberMonthlyUsd: config.MEMBER_MONTHLY_LIMIT_USD,
      maxAttempts: 3,
    },
    ...overrides,
  };
}
