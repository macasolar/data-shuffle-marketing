// Every table carries the dsm_ prefix: the database is shared with repcom and the scraper.
import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const usd = (name: string) => numeric(name, { precision: 14, scale: 6, mode: "number" });
const inList = (col: unknown, values: readonly string[]) =>
  sql`${col} in (${sql.raw(values.map((v) => `'${v}'`).join(","))})`;

// member: an online-presence user who owns companies through dsm_memberships, with no single tenant.
export const ROLES = ["platform_admin", "tenant_admin", "reviewer", "member"] as const;
export const JOB_STATUSES = [
  "queued",
  "running",
  "awaiting_approval",
  "succeeded",
  "failed",
  "cancelled",
  "over_budget",
  "waiting_budget",
] as const;
export const STEP_STATUSES = ["pending", "running", "awaiting_approval", "succeeded", "failed", "skipped"] as const;
export const COST_KINDS = ["llm", "image", "places", "storage"] as const;
export const ARTIFACT_KINDS = ["social_post", "article", "image", "audit", "plan"] as const;
// Artifact life: pending -> sending -> scheduled (Metricool) / proposed (site PR), or failed.
// needs_attention: sent, outcome unknown (no id back); a person checks the external service before a retry.
export const ARTIFACT_STATUSES = ["pending", "sending", "scheduled", "proposed", "failed", "needs_attention"] as const;
export const LEAD_CHANNELS = ["whatsapp", "form", "call", "audit", "other"] as const;
export const LEAD_STATUSES = ["new", "talking", "won", "lost"] as const;
export const CHECKLIST_STATUSES = ["pending", "done", "na"] as const;

export const SUBSCRIPTION_STATUSES = ["active", "trialing", "past_due", "canceled"] as const;
export const API_SCOPES = ["read", "write"] as const;
export type ApiScope = (typeof API_SCOPES)[number];
/** What a plan allows; null = unlimited. maxPeople counts the owner. */
export type PlanLimits = { maxCompanies: number | null; maxPeople: number | null; api: boolean; mcp: boolean; apiDailyRequests: number | null; ai: boolean; historyDays: number | null };

export type Role = (typeof ROLES)[number];
export const MEMBERSHIP_ROLES = ["owner", "editor"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];
export type StepStatus = (typeof STEP_STATUSES)[number];
export type CostKind = (typeof COST_KINDS)[number];
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];
export type ArtifactStatus = (typeof ARTIFACT_STATUSES)[number];

/**
 * Free-form JSON, passed whole to the prompts as {{tenant.settings}} (inside a data block).
 * Keys the code reads: siteUrl, domains, whatsapp, whatsappMessage, metricool.
 * Optional keys the v1 prompts read: voiceGuide, pillars, targetMix, audiences, cadence,
 * postingTimes, services, allowedHashtags. Any other key is kept and passed along.
 */
export type TenantSettings = {
  siteUrl?: string; // base for linkTarget paths
  domains?: string[]; // the tenant's own domains: links and the audit stay inside them
  whatsapp?: string; // digits with country code, for wa.me links
  whatsappMessage?: string; // prefilled text; {ref} is replaced by the piece's ref
  // reviewers: comma-separated emails Metricool notifies in "review" mode (createScheduledPostForReview).
  metricool?: { brandId?: string; mode?: "draft" | "review"; reviewers?: string };
  // The site connector (connectors/site/github.ts GitHubSiteSettings): owner, repo, baseBranch, tokenEnv GITHUB_TOKEN_*.
  // Validated there, so it stays unknown here.
  site?: unknown;
  voiceGuide?: unknown;
  pillars?: unknown;
  targetMix?: unknown;
  audiences?: unknown;
  cadence?: unknown;
  postingTimes?: unknown;
  services?: unknown;
  allowedHashtags?: unknown;
  [key: string]: unknown;
};

export const tenants = pgTable("dsm_tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  // Unguessable, stable path segment of the public file links (/f/<publicId>/...), so they never show the internal id.
  publicId: text("public_id").notNull().unique().default(sql`substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)`),
  name: text("name").notNull(),
  settings: jsonb("settings").$type<TenantSettings>().notNull().default({}),
  // null = no limit. POST /tenants requires a value, so only a deliberate edit makes it unlimited.
  monthlyLimitUsd: usd("monthly_limit_usd"),
  paused: boolean("paused").notNull().default(false),
  createdAt: createdAt(),
});

export const users = pgTable(
  "dsm_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").references(() => tenants.id),
    email: text("email").notNull().unique(),
    /** Null for an account made with Google or Microsoft that never set a password. */
    passwordHash: text("password_hash"),
    role: text("role").$type<Role>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("dsm_users_role", inList(t.role, ROLES)),
    // Only a platform admin or a member has no tenant (a member's companies are in dsm_memberships).
    check("dsm_users_tenant", sql`(${t.role} in ('platform_admin', 'member')) = (${t.tenantId} is null)`),
  ],
);

export const memberships = pgTable(
  "dsm_memberships",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    // owner manages the company (rename, delete, team); editor works on its presence.
    role: text("role").$type<MembershipRole>().notNull().default("owner"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.tenantId] }), check("dsm_memberships_role", inList(t.role, MEMBERSHIP_ROLES))],
);

// A link a company owner shares; only the sha256 of the token is stored.
export const invites = pgTable(
  "dsm_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    role: text("role").$type<MembershipRole>().notNull().default("editor"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedBy: uuid("accepted_by").references(() => users.id, { onDelete: "set null" }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [check("dsm_invites_role", inList(t.role, MEMBERSHIP_ROLES))],
);

export const tenantWorkflows = pgTable(
  "dsm_tenant_workflows",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    workflowId: text("workflow_id").notNull(),
    activeVersion: integer("active_version"),
    enabled: boolean("enabled").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.workflowId] })],
);

export const jobs = pgTable(
  "dsm_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    workflowId: text("workflow_id").notNull(),
    workflowVersion: integer("workflow_version").notNull(),
    workflowHash: text("workflow_hash").notNull(),
    input: jsonb("input").$type<Record<string, unknown>>().notNull(),
    status: text("status").$type<JobStatus>().notNull().default("queued"),
    createdBy: uuid("created_by").references(() => users.id),
    totalCostUsd: usd("total_cost_usd").notNull().default(0),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("dsm_jobs_status", inList(t.status, JOB_STATUSES)),
    index("dsm_jobs_tenant_status").on(t.tenantId, t.status),
    index("dsm_jobs_workflow").on(t.workflowId, t.workflowVersion),
  ],
);

export const jobSteps = pgTable(
  "dsm_job_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    // Position in workflow.yaml; steps run in this order.
    position: integer("position").notNull(),
    stepId: text("step_id").notNull(),
    kind: text("kind").notNull(),
    status: text("status").$type<StepStatus>().notNull().default("pending"),
    attempt: integer("attempt").notNull().default(0),
    workerId: text("worker_id"),
    output: jsonb("output"),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    check("dsm_job_steps_status", inList(t.status, STEP_STATUSES)),
    uniqueIndex("dsm_job_steps_job_step").on(t.jobId, t.stepId),
  ],
);

export const approvals = pgTable(
  "dsm_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobStepId: uuid("job_step_id")
      .notNull()
      .references(() => jobSteps.id, { onDelete: "cascade" }),
    decidedBy: uuid("decided_by").references(() => users.id),
    decision: text("decision").$type<"approve" | "reject">().notNull(),
    edits: jsonb("edits"),
    comment: text("comment"),
    createdAt: createdAt(),
  },
  (t) => [check("dsm_approvals_decision", inList(t.decision, ["approve", "reject"])), index("dsm_approvals_job_step").on(t.jobStepId)],
);

export const llmCalls = pgTable(
  "dsm_llm_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "cascade" }),
    stepId: text("step_id"),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptPath: text("prompt_path"),
    promptHash: text("prompt_hash"),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    // null when the price of the model is not known (never guessed).
    costUsd: usd("cost_usd"),
    latencyMs: integer("latency_ms"),
    prompt: text("prompt"),
    response: text("response"),
    createdAt: createdAt(),
  },
  (t) => [index("dsm_llm_calls_job").on(t.jobId)],
);

export const costs = pgTable(
  "dsm_costs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
    kind: text("kind").$type<CostKind>().notNull(),
    amountUsd: usd("amount_usd").notNull(),
    ref: text("ref"),
    createdAt: createdAt(),
  },
  (t) => [check("dsm_costs_kind", inList(t.kind, COST_KINDS)), index("dsm_costs_tenant_created").on(t.tenantId, t.createdAt)],
);

export const modelPrices = pgTable(
  "dsm_model_prices",
  {
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    validFrom: date("valid_from").notNull(),
    usdPerMtokIn: usd("usd_per_mtok_in"),
    usdPerMtokOut: usd("usd_per_mtok_out"),
    usdPerImage: usd("usd_per_image"),
    sourceUrl: text("source_url").notNull(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.model, t.validFrom] })],
);

export const workers = pgTable("dsm_workers", {
  id: text("id").primaryKey(),
  queues: text("queues").array().notNull(),
  codeVersion: text("code_version").notNull(),
  lastHeartbeat: timestamp("last_heartbeat", { withTimezone: true }).notNull().defaultNow(),
  currentStepId: uuid("current_step_id"),
});

export const artifacts = pgTable(
  "dsm_artifacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
    stepId: text("step_id"),
    kind: text("kind").$type<ArtifactKind>().notNull(),
    network: text("network"),
    // Position of the piece inside the step output (posts[i]), so a re-run finds its own row.
    itemIndex: integer("item_index").notNull().default(0),
    content: jsonb("content").notNull(),
    mediaUrl: text("media_url"),
    externalId: text("external_id"),
    status: text("status").$type<ArtifactStatus>().notNull().default("pending"),
    // Attribution code carried by every link and WhatsApp message of this piece.
    ref: text("ref").notNull(),
    // Filled by metrics-fetch from Metricool; null until measured.
    clicks: integer("clicks"),
    createdAt: createdAt(),
  },
  (t) => [
    check("dsm_artifacts_kind", inList(t.kind, ARTIFACT_KINDS)),
    check("dsm_artifacts_status", inList(t.status, ARTIFACT_STATUSES)),
    uniqueIndex("dsm_artifacts_tenant_ref").on(t.tenantId, t.ref),
    index("dsm_artifacts_job").on(t.jobId),
  ],
);

export const connections = pgTable(
  "dsm_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    provider: text("provider").notNull(),
    scope: text("scope").$type<"read" | "write">().notNull(),
    tokenEnc: text("token_enc"),
    refreshEnc: text("refresh_enc"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    clientInfo: jsonb("client_info"),
  },
  (t) => [
    check("dsm_connections_scope", inList(t.scope, ["read", "write"])),
    uniqueIndex("dsm_connections_tenant_provider_scope").on(t.tenantId, t.provider, t.scope),
  ],
);

export const kbProposals = pgTable(
  "dsm_kb_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
    source: text("source").notNull(),
    content: text("content").notNull(),
    reason: text("reason"),
    status: text("status").$type<"proposed" | "confirmed" | "rejected">().notNull().default("proposed"),
    kbEntryId: text("kb_entry_id"),
    decidedBy: uuid("decided_by").references(() => users.id),
    // Set by the person who confirms: kind decides freshness (price 90 days, legal 180), confirmedAt starts it.
    kind: text("kind").$type<"price" | "legal" | "general">(),
    confirmedAt: date("confirmed_at", { mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [
    check("dsm_kb_proposals_status", inList(t.status, ["proposed", "confirmed", "rejected"])),
    check("dsm_kb_proposals_kind", sql`${t.kind} is null or ${t.kind} in ('price','legal','general')`),
    // kbSync's query: confirmed proposals not yet written to the knowledge base.
    index("dsm_kb_proposals_to_sync").on(t.createdAt).where(sql`${t.status} = 'confirmed' and ${t.kbEntryId} is null`),
  ],
);

export const kbEvals = pgTable("dsm_kb_evals", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  coverage: numeric("coverage", { precision: 5, scale: 4, mode: "number" }),
  gaps: jsonb("gaps"),
  staleCited: integer("stale_cited").notNull().default(0),
  createdAt: createdAt(),
});

export const kbEntryStats = pgTable(
  "dsm_kb_entry_stats",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    entryId: text("entry_id").notNull(),
    cited: integer("cited").notNull().default(0),
    corrected: integer("corrected").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.entryId] })],
);

export const leads = pgTable(
  "dsm_leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    ref: text("ref"),
    artifactId: uuid("artifact_id").references(() => artifacts.id, { onDelete: "set null" }),
    channel: text("channel").$type<(typeof LEAD_CHANNELS)[number]>().notNull(),
    contact: text("contact"),
    notes: text("notes"),
    status: text("status").$type<(typeof LEAD_STATUSES)[number]>().notNull().default("new"),
    valueUsd: numeric("value_usd", { precision: 14, scale: 2, mode: "number" }),
    createdAt: createdAt(),
  },
  (t) => [
    check("dsm_leads_channel", inList(t.channel, LEAD_CHANNELS)),
    check("dsm_leads_status", inList(t.status, LEAD_STATUSES)),
    index("dsm_leads_tenant").on(t.tenantId, t.createdAt),
    index("dsm_leads_artifact").on(t.artifactId),
  ],
);

// Progress on the online-presence checklist. The items themselves live in the portal
// (front/src/checklist/); itemId is their stable id, so a renamed item keeps its progress.
export const checklistProgress = pgTable(
  "dsm_checklist_progress",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    itemId: text("item_id").notNull(),
    status: text("status").$type<(typeof CHECKLIST_STATUSES)[number]>().notNull().default("pending"),
    note: text("note"),
    // The task's saved data, by field id from the portal's sections.json; reused by later drafts.
    values: jsonb("values").$type<Record<string, string>>().notNull().default({}),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.itemId] }), check("dsm_checklist_status", inList(t.status, CHECKLIST_STATUSES))],
);

/** A file uploaded to a checklist field (logo, photo, document). Bytes on disk under UPLOADS_DIR at `path`. */
export const checklistFiles = pgTable(
  "dsm_checklist_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    itemId: text("item_id").notNull(),
    fieldId: text("field_id").notNull(),
    name: text("name").notNull(),
    path: text("path").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    // Text read from a document at upload (media/extract.ts) for a later AI step: null when not a
    // readable document or it could not be read, "" when it has no text (a scanned PDF).
    text: text("text"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Soft delete: a version inside its retention may still reference the file; the daily purge erases it when none does.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("dsm_checklist_files_item").on(t.tenantId, t.itemId)],
);

// "Que lo haga Data-Shuffle": a company asks Data-Shuffle to do one task of the presence guide for it.
export const helpRequests = pgTable(
  "dsm_help_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    note: text("note"),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("dsm_help_requests_created").on(t.createdAt)],
);

// The text of a company's website, read without AI by the presence wizard's check (home page plus a few
// relevant subpages). Replaced on every check; kept for a later AI step (profile, context, drafts).
export const sitePages = pgTable(
  "dsm_site_pages",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    headings: jsonb("headings").$type<string[]>().notNull().default([]),
    text: text("text").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.url] })],
);

// Platform-wide switches (the global kill switch). Key "paused" -> true/false.
export const settings = pgTable("dsm_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

// Plans are seeded by migration 0010. A user with no subscription row is on "free".
export const SIGN_IN_PROVIDERS = ["google", "microsoft"] as const;
/** Sign-in with Google or Microsoft: one row per provider account, matched by provider and subject, never by email alone. */
export const identities = pgTable(
  "dsm_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<(typeof SIGN_IN_PROVIDERS)[number]>().notNull(),
    subject: text("subject").notNull(),
    email: text("email"),
    createdAt: createdAt(),
  },
  (t) => [unique("dsm_identities_provider_subject").on(t.provider, t.subject), index("dsm_identities_user").on(t.userId), check("dsm_identities_provider", inList(t.provider, SIGN_IN_PROVIDERS))],
);

export const plans = pgTable("dsm_plans", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  priceUsd: numeric("price_usd", { precision: 10, scale: 2, mode: "number" }).notNull(),
  limits: jsonb("limits").$type<PlanLimits>().notNull(),
  sort: integer("sort").notNull(),
});

export const subscriptions = pgTable(
  "dsm_subscriptions",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id),
    status: text("status").notNull().default("active"),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    provider: text("provider").notNull().default("manual"),
    providerCustomerId: text("provider_customer_id"),
    providerSubscriptionId: text("provider_subscription_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("dsm_subscriptions_status", inList(t.status, SUBSCRIPTION_STATUSES))],
);

// Only the sha256 of the secret is stored; prefix (first 12 chars) is for display.
export const apiKeys = pgTable("dsm_api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  scopes: text("scopes").array().$type<ApiScope[]>().notNull(),
  // The one company a key reaches; null only for OAuth access rows (they reach the person's memberships).
  tenantId: uuid("tenant_id").references(() => tenants.id),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
});

// Daily request counter per key, for the plan's apiDailyRequests quota.
export const apiUsage = pgTable(
  "dsm_api_usage",
  {
    keyId: uuid("key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    requests: integer("requests").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.keyId, t.day] })],
);

// OAuth 2.1 for the MCP connector (docs/PLATFORM-STATUS.md). Public clients (PKCE, no secret) register themselves.
export const oauthClients = pgTable("dsm_oauth_clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  redirectUris: text("redirect_uris").array().notNull(),
  createdAt: createdAt(),
});

// One-time authorization codes, stored hashed; deleted when exchanged.
export const oauthCodes = pgTable("dsm_oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  write: boolean("write").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// A connection = one authorization: the refresh token (hashed, rotated in place) and the current access key.
export const oauthConnections = pgTable("dsm_oauth_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  refreshHash: text("refresh_hash").notNull().unique(),
  apiKeyId: uuid("api_key_id").references(() => apiKeys.id, { onDelete: "set null" }),
  write: boolean("write").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

// Every change made through the public API (key or OAuth connection): one row per field, status or note, so owners
// and editors can see it and undo it. `fieldId` is the global id `task/field`.
export const CHANGE_KINDS = ["value", "status", "note", "file", "context", "decision"] as const;
export const changes = pgTable(
  "dsm_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    actorType: text("actor_type").$type<"key" | "connection" | "user">().notNull(),
    actorId: uuid("actor_id").notNull(),
    actorLabel: text("actor_label").notNull(),
    taskId: text("task_id").notNull(),
    fieldId: text("field_id"),
    kind: text("kind").$type<(typeof CHANGE_KINDS)[number]>().notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoneBy: uuid("undone_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [index("dsm_changes_tenant_at").on(t.tenantId, t.at), check("dsm_changes_kind", inList(t.kind, CHANGE_KINDS))],
);

// Responses kept 24 hours for the Idempotency-Key header of the API's writes (same user, key and request = same answer).
export const idempotency = pgTable(
  "dsm_idempotency",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    response: jsonb("response").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

// Webhooks of a company: signed POSTs when a task changes, a plan is ready or a job ends. The secret is kept to sign each delivery.
export const WEBHOOK_EVENTS = ["task.updated", "plan.ready", "job.finished", "version.created"] as const;
export const webhooks = pgTable(
  "dsm_webhooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    url: text("url").notNull(),
    events: text("events").array().$type<(typeof WEBHOOK_EVENTS)[number][]>().notNull(),
    secret: text("secret").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    lastDeliveryAt: timestamp("last_delivery_at", { withTimezone: true }),
    lastStatus: integer("last_status"),
    failures: integer("failures").notNull().default(0),
  },
  (t) => [index("dsm_webhooks_tenant").on(t.tenantId)],
);

// A saved copy of everything a company wrote in the guide (progress, file ids, context): to compare and to restore.
export const VERSION_KINDS = ["manual", "monthly", "before_plan", "before_ai_apply", "before_restore"] as const;
export type VersionSnapshot = {
  progress: { itemId: string; status: string; note: string | null; values: Record<string, string> }[];
  files: { id: string; itemId: string; fieldId: string; name: string }[];
  context: string;
  /** Absent in versions saved before decisions existed. */
  decisions?: { id: string; title: string; body: string; status: string }[];
};
export const versions = pgTable(
  "dsm_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    name: text("name").notNull(),
    kind: text("kind").$type<(typeof VERSION_KINDS)[number]>().notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    snapshot: jsonb("snapshot").$type<VersionSnapshot>().notNull(),
  },
  (t) => [index("dsm_versions_tenant_at").on(t.tenantId, t.createdAt), check("dsm_versions_kind", inList(t.kind, VERSION_KINDS))],
);

// Single-use upload links (create_upload_url): only the sha256 of the token is kept. The PUT acts as the key or connection that made it.
export const uploadTokens = pgTable(
  "dsm_upload_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    target: text("target").notNull(),
    filename: text("filename").notNull(),
    mime: text("mime"),
    apiKeyId: uuid("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [index("dsm_upload_tokens_expires").on(t.expiresAt)],
);

// What the business decided and why (domain, naming, networks...), so the person and their assistant remember. Soft-deleted.
export const DECISION_STATUSES = ["decided", "proposed", "rejected"] as const;
export const decisions = pgTable(
  "dsm_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    status: text("status").$type<(typeof DECISION_STATUSES)[number]>().notNull().default("decided"),
    createdByType: text("created_by_type").$type<"key" | "connection" | "user">().notNull(),
    createdById: uuid("created_by_id").notNull(),
    createdByLabel: text("created_by_label").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("dsm_decisions_tenant_at").on(t.tenantId, t.at),
    check("dsm_decisions_status", inList(t.status, DECISION_STATUSES)),
    check("dsm_decisions_title", sql`char_length(${t.title}) between 1 and 200`),
    check("dsm_decisions_body", sql`char_length(${t.body}) <= 5000`),
  ],
);
