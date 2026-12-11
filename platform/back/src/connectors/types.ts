// Interfaces the step handlers call. Implementations live in connectors/<name>/, media/ and render/
// and are wired in engine/deps.ts. Handlers never import an implementation directly, so tests inject fakes.

// ---------- Knowledge base ----------

export type KbEntryStatus = "proposed" | "confirmed";

export type KbEntry = {
  id: string;
  tenantId: string;
  content: string;
  status: KbEntryStatus;
  // "price" and "legal" entries expire (90 and 180 days); anything else does not.
  kind?: "price" | "legal" | "general";
  topic?: string;
  source?: string;
  confirmedAt: string | null; // ISO date of the last confirmation
};

export interface KnowledgeBase {
  /** Entries of this tenant matching a query. The caller still filters by tenant and status. */
  search(tenantId: string, query: string, opts?: { limit?: number }): Promise<KbEntry[]>;
  /** Entries by id, for the citations check. Unknown ids are simply absent from the result. */
  getEntries(tenantId: string, ids: string[]): Promise<KbEntry[]>;
  /**
   * Writes an entry a person confirmed (in the portal, or in facts/ for the seed). Returns its id. Never called
   * by a model step. confirmedAt keeps the original confirmation date (YYYY-MM-DD); default today.
   */
  addConfirmed(tenantId: string, entry: { content: string; source: string; kind?: KbEntry["kind"]; topic?: string; confirmedAt?: string }): Promise<{ id: string }>;
}

/** One fact read from a source to import (the repo's facts/ for customer 1). */
export type FactRecord = {
  content: string;
  source: string; // file and anchor it came from
  kind?: KbEntry["kind"];
  topic?: string;
  confirmedAt: string | null;
  pendingConfirmation: boolean; // "POR CONFIRMAR" facts are imported as proposed, never confirmed
};

export interface FactsSource {
  load(): Promise<FactRecord[]>;
}

// ---------- Metricool (MCP over OAuth, per tenant) ----------

export type MetricoolNetwork = "linkedin" | "instagram" | "facebook" | "gbp";

export type MetricoolBrand = { id: string; name: string; networks: string[] };

export type MetricoolPostInput = {
  brandId: string;
  network: MetricoolNetwork;
  text: string;
  publishAt: string; // ISO date-time with offset
  timezone: string; // e.g. America/Panama
  mediaUrls: string[]; // public URLs only
  firstComment?: string;
  // draft: saved unpublished; review: sent to the review queue. Never published live in the MVP.
  mode: "draft" | "review";
};

/** Metricool took the post but its answer carried no id we can read: it may exist. Never retried blindly. */
export class ScheduledWithoutIdError extends Error {}

export type MetricoolScheduledPost = {
  id: string;
  network: string;
  text: string;
  publishAt: string;
};

export type MetricoolPostMetrics = {
  postId: string;
  network: string;
  clicks: number | null;
  impressions: number | null;
  interactions: number | null;
};

/** A Google Business Profile search phrase that found the profile. */
export type GbpSearchKeyword = { keyword: string; impressions: number | null };

/** One published piece with its numbers, joined with what the platform knows about it (metrics-fetch output). */
export type PieceMetrics = {
  ref: string;
  network: string;
  externalId: string;
  postType: string | null;
  cta: string | null;
  linkTarget: string | null;
  publishAt: string | null;
  clicks: number | null;
  impressions: number | null;
  interactions: number | null;
  leads: number;
};

export type MetricsResult = { from: string; to: string; pieces: PieceMetrics[]; gbpSearchKeywords: GbpSearchKeyword[] };

export interface MetricoolClient {
  listBrands(): Promise<MetricoolBrand[]>;
  /** Write scope only. Returns the Metricool post id. */
  schedulePost(post: MetricoolPostInput): Promise<{ id: string }>;
  /** Used after a crash to find a post that was sent but whose id was not saved. */
  getScheduledPosts(q: { brandId: string; from: string; to: string }): Promise<MetricoolScheduledPost[]>;
  getPostMetrics(q: { brandId: string; from: string; to: string }): Promise<MetricoolPostMetrics[]>;
  /** Search phrases that found the Business Profile; empty when the brand has no GBP connected. */
  getGbpSearchKeywords(q: { brandId: string; from: string; to: string }): Promise<GbpSearchKeyword[]>;
  /** Metricool's best time to post on a network between two dates (YYYY-MM-DD), as ISO date-time, or null. */
  bestTime(q: { brandId: string; network: MetricoolNetwork; from: string; to: string; timezone: string }): Promise<string | null>;
  /** Raw analytics for reports and the audit. */
  getAnalytics(q: { brandId: string; network: string; metrics: string[]; from: string; to: string }): Promise<Record<string, unknown>>;
}

export interface MetricoolOAuth {
  /** Starts the OAuth (PKCE) flow for a tenant and scope; the connector keeps the verifier and state. */
  start(tenantId: string, scope: "read" | "write", redirectUri: string): Promise<{ authorizeUrl: string }>;
  /** Finishes it from the callback query, stores encrypted tokens in dsm_connections, returns the tenant. */
  finish(params: { code: string; state: string }, redirectUri: string): Promise<{ tenantId: string; scope: "read" | "write" }>;
}

// ---------- Site (docs/PLATFORM-PLAN.md "Site connector") ----------

export type SiteModel = {
  types: { name: string; path: string; fields: Record<string, unknown>; imagesPath?: string }[];
  branchPrefixes?: Record<string, string>;
};

export type ContentRef = { type: string; id: string; url: string; title?: string };

/** What a list() of posts returns: enough for a new article to choose its internal links. */
export type ListedPost = ContentRef & {
  excerpt?: string;
  service?: string; // the pillar or service page it belongs to
  draft?: boolean;
  opening?: string; // first paragraph
  faq?: { question: string; answer: string }[];
  case?: string; // the client case it tells, if any
  publishedAt?: string;
};

export type ContentItem = ContentRef & { frontmatter: Record<string, unknown>; body: string };

export type ContentFile = { path: string; contentBase64: string };

export type ContentChange =
  | { action: "create"; type: string; slug: string; frontmatter: Record<string, unknown>; body: string; files: ContentFile[] }
  | { action: "update"; ref: ContentRef; frontmatter?: Record<string, unknown>; body?: string };

export type ChangeRequest = { id: string; url: string; branch: string };

export type ChangeStatus = "open" | "checks_failed" | "merged" | "rejected";

export interface SiteConnector {
  capabilities: { pages: boolean; posts: boolean; media: boolean; checks: boolean };
  describe(): Promise<SiteModel>;
  list(type: string): Promise<ListedPost[]>;
  get(ref: ContentRef): Promise<ContentItem>;
  /** Only proposes (a PR or a pending post), never publishes. Idempotent per slug: a retry finds the same proposal. */
  propose(changes: ContentChange[]): Promise<ChangeRequest>;
  status(id: string): Promise<ChangeStatus>;
}

// ---------- Media, rendering, images ----------

export interface MediaStore {
  /** Uploads under a random, unguessable path and returns its public URL. */
  put(tenantId: string, name: string, bytes: Buffer, contentType: string): Promise<{ url: string }>;
}

export type RenderRequest = {
  template: string; // brand/templates/<template>.html
  fields: Record<string, string>;
  slides?: { title: string; body: string }[];
};

export interface TemplateRenderer {
  /** One PNG per page: one for a single image, one per slide for a carousel. */
  render(req: RenderRequest): Promise<{ pngs: Buffer[] }>;
}

export interface ImageGenerator {
  generate(req: { prompt: string; model: string; aspectRatio?: `${number}:${number}` }): Promise<{
    png: Buffer;
    model: string;
    costUsd: number | null; // null when the price is unknown
  }>;
}

// ---------- Presence audit ----------

export type AuditDatum = { source: string; url?: string; data: unknown };

export type AuditTarget = {
  site: string; // validated public http(s) URL of the business being audited (job input `sitio`)
  business?: string; // job input `negocio`
  whatsapp?: string; // job input `whatsapp`
};

export interface AuditSources {
  /**
   * Public data about the audited business: its site, PageSpeed, its Business Profile.
   * Implementations fetch pages only through connectors/safe-fetch.ts (http/https, public addresses
   * checked at connect time, timeouts, size caps). Everything returned is untrusted data.
   */
  /** quick: skips PageSpeed and the Business Profile hook, so it answers within a web request. */
  /** crawl: adds "site.pages", the home page and its few most relevant subpages (connectors/audit/crawl.ts). */
  collect(q: { tenantId: string; target: AuditTarget; quick?: boolean; crawl?: boolean }): Promise<AuditDatum[]>;
}
