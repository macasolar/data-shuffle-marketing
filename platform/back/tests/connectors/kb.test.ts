import { describe, expect, it } from "vitest";
import { createKnowledgeBase } from "../../src/connectors/kb/index.js";
import { TENANT_A, TENANT_B } from "../fakes.js";
import { fakeMcp } from "./metricool-mcp-fake.js";

const entries = [
  { id: "a1", content: "hecho A", tags: [`tenant:${TENANT_A}`, "status:confirmed", "confirmed:2026-10-30", "kind:price"] },
  { id: "a2", content: "propuesto A", tags: [`tenant:${TENANT_A}`] },
  { id: "a3", text: "por metadata", metadata: { tenant_id: TENANT_A, status: "confirmed", confirmed_at: "2026-11-01T10:00:00Z", source: "facts/x.md#y" } },
  { id: "b1", content: "hecho B", tags: [`tenant:${TENANT_B}`, "status:confirmed"] },
  { id: "n1", content: "sin tenant" },
  { bad: true },
];

function setup(addReply: unknown = { id: "new1" }) {
  const mcp = fakeMcp({ search_entries: { results: entries }, get_entries: entries, add_entry: addReply });
  const logs: string[] = [];
  const kb = createKnowledgeBase({ url: "https://kb.example/mcp", apiKey: "kb_test", connect: mcp.connect, log: (m) => logs.push(m), now: () => new Date("2026-12-06T15:00:00Z") });
  return { kb, calls: mcp.calls, logs };
}

describe("KnowledgeBase", () => {
  it("returns only the requested tenant's entries, with status from the KB, and logs the rest", async () => {
    const { kb, calls, logs } = setup();
    const found = await kb.search(TENANT_A, "precio", { limit: 5 });
    expect(found.map((e) => [e.id, e.status])).toEqual([
      ["a1", "confirmed"],
      ["a2", "proposed"],
      ["a3", "confirmed"],
    ]);
    expect(found[0]).toMatchObject({ kind: "price", confirmedAt: "2026-10-30" });
    expect(found[2]).toMatchObject({ content: "por metadata", confirmedAt: "2026-11-01", source: "facts/x.md#y" });
    expect(calls[0]).toMatchObject({ tool: "search_entries", bearer: "kb_test", args: { query: "precio", limit: 5, tags: [`tenant:${TENANT_A}`] } });
    expect(logs[0]).toMatch(/dropped 3 entries/);
    expect(logs.join()).not.toContain("hecho B");
    expect((await kb.search(TENANT_B, "x")).map((e) => e.id)).toEqual(["b1"]);
  });

  it("getEntries keeps only asked ids of the tenant", async () => {
    const { kb } = setup();
    expect((await kb.getEntries(TENANT_A, ["a1", "b1", "zz"])).map((e) => e.id)).toEqual(["a1"]);
    expect(await kb.getEntries(TENANT_A, [])).toEqual([]);
  });

  it("addConfirmed tags tenant and status and needs an id back", async () => {
    const { kb, calls } = setup();
    expect(await kb.addConfirmed(TENANT_A, { content: "nuevo", source: "portal", kind: "legal" })).toEqual({ id: "new1" });
    expect(calls[0]!.args).toMatchObject({
      content: "nuevo",
      tags: [`tenant:${TENANT_A}`, "status:confirmed", "confirmed:2026-12-06", "kind:legal"],
      metadata: { tenant_id: TENANT_A, status: "confirmed", source: "portal" },
    });
    await expect(setup({ ok: 1 }).kb.addConfirmed(TENANT_A, { content: "x", source: "y" })).rejects.toThrow(/no entry id/);
  });
});
