import { z } from "zod";
import { callTool, httpTransport, unwrap, warn, type Connect, type Log } from "../metricool/mcp.js";
import { panamaToday } from "../../workflows/template.js";
import type { KbEntry, KnowledgeBase } from "../types.js";

// The platform's knowledge base (knowledgebase.1-q.io) over MCP with the platform's own API key.
// Its tool names and arguments are NOT known yet: everything server-specific lives in the adapter below,
// whose defaults are guesses marked TODO(verify). The tenant filter does not trust the server: every
// entry returned is checked here and dropped (and logged) when it is not the requested tenant's.

type NewEntry = Parameters<KnowledgeBase["addConfirmed"]>[1];

/** What the knowledge base returns for one entry, before mapping. Loose on purpose until the real shape is known. */
const RawEntry = z.looseObject({
  id: z.union([z.string().min(1), z.number()]).transform(String),
  content: z.string().optional(),
  text: z.string().optional(),
  tags: z.array(z.string()).default([]),
  metadata: z.record(z.string(), z.unknown()).default({}),
});
export type RawEntry = z.infer<typeof RawEntry>;

export type KbAdapter = {
  tools: { search: string; get: string; add: string };
  searchArgs(tenantId: string, query: string, limit: number): Record<string, unknown>;
  getArgs(tenantId: string, ids: string[]): Record<string, unknown>;
  addArgs(tenantId: string, entry: NewEntry, confirmedAt: string): Record<string, unknown>;
  /** The list of entries inside a search or get result. */
  entries(payload: unknown): unknown[];
  /** The new entry's id inside an add result. */
  addedId(payload: unknown): string | undefined;
};

const tag = (raw: RawEntry, prefix: string) => raw.tags.find((t) => t.startsWith(prefix))?.slice(prefix.length);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

// TODO(verify): every tool name and argument below. Tenant and status ride as tags ("tenant:<id>",
// "status:confirmed", "confirmed:<YYYY-MM-DD>") and in metadata, so either kind of server can carry them.
export const defaultKbAdapter: KbAdapter = {
  tools: { search: "search_entries", get: "get_entries", add: "add_entry" },
  searchArgs: (tenantId, query, limit) => ({ query, limit, tags: [`tenant:${tenantId}`], namespace: tenantId }),
  getArgs: (tenantId, ids) => ({ ids, namespace: tenantId }),
  addArgs: (tenantId, e, confirmedAt) => ({
    content: e.content,
    namespace: tenantId,
    tags: [`tenant:${tenantId}`, "status:confirmed", `confirmed:${confirmedAt}`, ...(e.kind ? [`kind:${e.kind}`] : []), ...(e.topic ? [`topic:${e.topic}`] : [])],
    metadata: { tenant_id: tenantId, status: "confirmed", confirmed_at: confirmedAt, kind: e.kind, topic: e.topic, source: e.source },
  }),
  entries(payload) {
    const v = unwrap(payload);
    if (Array.isArray(v)) return v;
    const o = v as { entries?: unknown; results?: unknown } | null;
    return Array.isArray(o?.entries) ? o.entries : Array.isArray(o?.results) ? o.results : [];
  },
  addedId(payload) {
    const r = z.looseObject({ id: z.union([z.string().min(1), z.number()]) }).safeParse(unwrap(payload));
    return r.success ? String(r.data.id) : undefined;
  },
};

/**
 * Maps a raw entry. Status: confirmed only when the KB says so (metadata.status or the status:confirmed tag that
 * addConfirmed writes). The platform writes to the KB only what a person confirmed, and proposals stay in
 * dsm_kb_proposals until then, so a KB with no status field of its own still answers correctly.
 */
export function toEntry(raw: RawEntry): KbEntry | undefined {
  const m = raw.metadata;
  const tenantId = str(m.tenant_id) ?? str(m.tenantId) ?? tag(raw, "tenant:");
  const content = raw.content ?? raw.text;
  if (!tenantId || content === undefined) return undefined;
  const status = (str(m.status) ?? tag(raw, "status:")) === "confirmed" ? "confirmed" : "proposed";
  const kind = str(m.kind) ?? tag(raw, "kind:");
  const confirmedAt = str(m.confirmed_at) ?? str(m.confirmedAt) ?? tag(raw, "confirmed:") ?? null;
  return {
    id: raw.id,
    tenantId,
    content,
    status,
    kind: kind === "price" || kind === "legal" || kind === "general" ? kind : undefined,
    topic: str(m.topic) ?? tag(raw, "topic:"),
    source: str(m.source),
    confirmedAt: confirmedAt && /^\d{4}-\d{2}-\d{2}/.test(confirmedAt) ? confirmedAt.slice(0, 10) : null,
  };
}

export type KnowledgeBaseOptions = { url: string; apiKey: string; connect?: Connect; adapter?: KbAdapter; log?: Log; now?: () => Date };

export function createKnowledgeBase(opts: KnowledgeBaseOptions): KnowledgeBase {
  const connect = opts.connect ?? httpTransport(opts.url);
  const a = opts.adapter ?? defaultKbAdapter;
  const log = opts.log ?? warn;
  const now = opts.now ?? (() => new Date());

  async function fetchEntries(tenantId: string, tool: string, args: Record<string, unknown>): Promise<KbEntry[]> {
    const out: KbEntry[] = [];
    let dropped = 0;
    for (const item of a.entries(await callTool(connect, opts.apiKey, tool, args))) {
      const raw = RawEntry.safeParse(item);
      const e = raw.success ? toEntry(raw.data) : undefined;
      if (e?.tenantId === tenantId) out.push(e);
      else dropped++;
    }
    // Ids only in the log, never content: an entry of another tenant must not leak anywhere.
    if (dropped) log(`kb ${tool}: dropped ${dropped} entr${dropped === 1 ? "y" : "ies"} not belonging to the tenant or not readable`, { tenantId });
    return out;
  }

  return {
    async search(tenantId, query, o) {
      return fetchEntries(tenantId, a.tools.search, a.searchArgs(tenantId, query, o?.limit ?? 20));
    },
    async getEntries(tenantId, ids) {
      if (!ids.length) return [];
      const wanted = new Set(ids);
      return (await fetchEntries(tenantId, a.tools.get, a.getArgs(tenantId, ids))).filter((e) => wanted.has(e.id));
    },
    async addConfirmed(tenantId, entry) {
      const payload = await callTool(connect, opts.apiKey, a.tools.add, a.addArgs(tenantId, entry, entry.confirmedAt ?? panamaToday(now())));
      const id = a.addedId(payload);
      if (!id) throw new Error(`kb ${a.tools.add}: no entry id in the response`);
      return { id };
    },
  };
}
