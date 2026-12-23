// Files for an AI assistant: brand kit slots and task fields over REST and MCP (base64), SVG safety, field types in get_task.
// Same mock database as api-writes.test.ts: each awaited query takes the next queued result.
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const results: unknown[][] = [];
const inserts: Record<string, unknown>[][] = [];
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
          : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("../src/webhooks/webhooks.js", async (orig) => ({ ...(await orig<typeof import("../src/webhooks/webhooks.js")>()), emit: vi.fn(async () => {}) }));
const FILE_ID = "00000000-0000-4000-8000-0000000000f1";
vi.mock("../src/media/checklist-files.js", async (orig) => ({
  ...(await orig<typeof import("../src/media/checklist-files.js")>()),
  saveChecklistFile: vi.fn(async (f: { name: string; mime: string; body: Buffer }) => ({ id: "00000000-0000-4000-8000-0000000000f1", name: f.name, mime: f.mime, size: f.body.length, createdAt: new Date("2026-12-12T10:00:00Z") })),
  removeChecklistFile: vi.fn(async () => {}),
}));
vi.mock("../src/engine/engine.js", async (orig) => ({ ...(await orig<typeof import("../src/engine/engine.js")>()), createJob: vi.fn(async (_d: unknown, q: { workflowId: string }) => ({ id: "00000000-0000-4000-8000-0000000000c1", status: "queued", ...q })) }));

const { buildApp } = await import("../src/app.js");
const { emit } = await import("../src/webhooks/webhooks.js");
const { saveChecklistFile } = await import("../src/media/checklist-files.js");
const { createJob } = await import("../src/engine/engine.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true };
const pro = { id: "pro", name: "Pro", priceUsd: 15, limits, status: "active", periodEnd: null };
const company = (id = TENANT_A) => ({ id, name: "Panadería Luz", role: "owner" });
const keyRow = (scopes = ["read", "write"]) => ({ key: { id: KEY, name: "CI", tenantId: TENANT_A, scopes, revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } });
const authed = (key = keyRow()) => [[key], [{ id: U, role: "member" }], [pro], [{ requests: 1 }], []];
const bearer = { authorization: "Bearer dsk_live_test-secret" };
const REGISTRATION = "legal-identity/registration-documents"; // a multiple-file field

let app: FastifyInstance;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  const d = makeDeps();
  app = await buildApp({ deps: () => d.deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  inserts.splice(0);
  vi.mocked(emit).mockClear();
  vi.mocked(createJob).mockClear();
  vi.mocked(saveChecklistFile).mockClear();
});

const api = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, queued: unknown[][], payload?: object, headers: Record<string, string> = {}) => {
  results.push(...queued);
  return app.inject({ method, url: `/api/v1${url}`, payload, headers: { ...bearer, ...headers } });
};
const changeRows = () => inserts.flat().filter((r) => "kind" in r);
const multipartBody = (name: string, type: string, data: string) => {
  const b = "XBOUNDARYX";
  return { payload: Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n${data}\r\n--${b}--\r\n`, "latin1"), headers: { "content-type": `multipart/form-data; boundary=${b}` } };
};
const PNG = "\x89PNG\r\n\x1a\nDATA"; // 12 bytes
const upload = (task: string, field: string, queued: unknown[][], name = "logo.png", type = "image/png", data = PNG) => {
  results.push(...queued);
  const m = multipartBody(name, type, data);
  return app.inject({ method: "POST", url: `/api/v1/companies/${TENANT_A}/tasks/${task}/fields/${field}/files`, payload: m.payload, headers: { ...bearer, ...m.headers } });
};


const { svgProblem } = await import("../src/media/svg.js");

const PDF = "%PDF-1.4";
const kitUpload = (slot: string, queued: unknown[][], name = "logo.png", type = "image/png", data = PNG) => {
  results.push(...queued);
  const m = multipartBody(name, type, data);
  return app.inject({ method: "POST", url: `/api/v1/companies/${TENANT_A}/brand-kit/files/${slot}`, payload: m.payload, headers: { ...bearer, ...m.headers } });
};
const SVG_OK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><rect width="10" height="10" fill="url(#g)"/><use href="#g"/></svg>';
const rpc = (queued: unknown[][], name: string, args: object) => {
  results.push(...queued);
  return app.inject({
    method: "POST",
    url: "/api/mcp",
    headers: { ...bearer, accept: "application/json, text/event-stream", "content-type": "application/json" },
    payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
};
const b64 = (s: string) => Buffer.from(s, "latin1").toString("base64");
const out = (res: { json(): { result?: { isError?: boolean; content: { text: string }[] }; error?: unknown } }) => res.json().result?.content[0]?.text ?? "";

describe("brand kit files over REST", () => {
  test("png and a safe svg go into a slot: 201, stored under media-kit, history and webhook", async () => {
    const png = await kitUpload("logo-primary", [...authed(), [company()], [], [], [{ publicId: "abcdef0123456789" }]]);
    expect(png.statusCode, png.body).toBe(201);
    expect(png.json()).toMatchObject({ id: FILE_ID, field: "media-kit/logo-primary", name: "logo.png", mime: "image/png", size: 12 });
    expect(saveChecklistFile).toHaveBeenCalledWith(expect.objectContaining({ tenantId: TENANT_A, itemId: "media-kit", fieldId: "logo-primary" }));
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "file", taskId: "media-kit", fieldId: "media-kit/logo-primary", newValue: "logo.png" })]);
    expect(emit).toHaveBeenCalledWith(TENANT_A, "task.updated", expect.objectContaining({ source: "api" }));
    const svg = await kitUpload("logo-dark", [...authed(), [company()], [], [], [{ publicId: "abcdef0123456789" }]], "dark.svg", "image/svg+xml", SVG_OK);
    expect(svg.statusCode, svg.body).toBe(201);
  });

  test("a malicious svg is rejected as unsafe_svg and nothing is stored", async () => {
    const bad = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><rect/></a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div/></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://evil.example/x)"/></svg>',
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"/>',
    ];
    for (const svg of bad) {
      const res = await kitUpload("logo-vector", [...authed(), [company()]], "x.svg", "image/svg+xml", svg);
      expect(res.statusCode, svg).toBe(400);
      expect(res.json().error.code, svg).toBe("unsafe_svg");
    }
    const notSvg = await kitUpload("logo-vector", [...authed(), [company()]], "x.svg", "image/svg+xml", "hello");
    expect(notSvg.json().error.code).toBe("mime_mismatch");
    expect(saveChecklistFile).not.toHaveBeenCalled();
  });

  test("a type the slot does not accept, a text slot and an unknown slot are refused", async () => {
    const jpeg = await kitUpload("app-icon", [...authed(), [company()]], "a.jpg", "image/jpeg", "\xff\xd8\xffDATA");
    expect(jpeg.statusCode).toBe(415);
    expect(jpeg.json().error.code).toBe("wrong_type_for_slot");
    const video = await kitUpload("logo-primary", [...authed(), [company()]], "a.mp4", "video/mp4", "ftypmp42");
    expect(video.json().error.code).toBe("wrong_type_for_slot");
    const text = await kitUpload("tagline", [...authed(), [company()]]);
    expect(text.json().error.code).toBe("not_a_file_slot");
    const none = await kitUpload("nope", [...authed(), [company()]]);
    expect(none.json().error.code).toBe("unknown_slot");
    const ro = await kitUpload("logo-primary", authed(keyRow(["read"])));
    expect(ro.statusCode).toBe(403);
    expect(saveChecklistFile).not.toHaveBeenCalled();
  });

  test("the bytes must match the declared type", async () => {
    const res = await kitUpload("logo-primary", [...authed(), [company()]], "a.png", "image/png", "not a png at all");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("mime_mismatch");
  });

  test("a single slot that has its file is 409; a multiple slot takes another", async () => {
    const full = await kitUpload("logo-primary", [...authed(), [company()], [{ id: FILE_ID }]]);
    expect(full.statusCode).toBe(409);
    expect(full.json().error.code).toBe("file_exists");
    const more = await kitUpload("logo-vector", [...authed(), [company()], [{ id: FILE_ID }], []], "v.pdf", "application/pdf", PDF);
    expect(more.statusCode, more.body).toBe(201);
  });

  test("a kit-backed task field points to its kit slots instead of taking the file", async () => {
    const res = await upload("logo-variants", "square-symbol", [...authed(), [company()]]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({ code: "kit_field", message: expect.stringContaining("logo-symbol") });
  });

  test("DELETE removes a kit file with history; a file of another place is 404", async () => {
    const row = { id: FILE_ID, tenantId: TENANT_A, itemId: "media-kit", fieldId: "logo-primary", path: "x", name: "logo.png" };
    const ok = await api("DELETE", `/companies/${TENANT_A}/brand-kit/files/${FILE_ID}`, [...authed(), [company()], [row], []]);
    expect(ok.statusCode, ok.body).toBe(204);
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "file", taskId: "media-kit", fieldId: "media-kit/logo-primary", oldValue: "logo.png", newValue: null })]);
    const none = await api("DELETE", `/companies/${TENANT_A}/brand-kit/files/${FILE_ID}`, [...authed(), [company()], []]);
    expect(none.statusCode).toBe(404);
  });

  test("GET brand-kit lists the files per file slot with the accepted types", async () => {
    const file = { id: FILE_ID, fieldId: "logo-primary", name: "logo.png", mime: "image/png", size: 12, createdAt: new Date("2026-12-12T10:00:00Z") };
    const res = await api("GET", `/companies/${TENANT_A}/brand-kit`, [...authed(), [company()], [{ values: {} }], [file], [{ publicId: "abcdef0123456789" }]]);
    const slots = res.json().slots as { id: string; accept?: string; files?: { id: string }[] }[];
    expect(slots.find((s) => s.id === "logo-primary")).toMatchObject({ accept: expect.stringContaining("image/svg+xml"), files: [{ id: FILE_ID }] });
    expect(slots.find((s) => s.id === "logo-dark")?.files).toEqual([]);
    expect(slots.find((s) => s.id === "tagline")?.files).toBeUndefined();
  });
});

describe("MCP files", () => {
  test("upload_file puts base64 into a task field, by id or by name, and infers the type from the name", async () => {
    const res = await rpc([...authed(), [company()], [], []], "upload_file", { company_id: TENANT_A, target: "legal-identity/registration-documents", filename: "acta.pdf", content_base64: b64(PDF) });
    expect(res.json().result.isError, out(res)).toBeUndefined();
    expect(JSON.parse(out(res))).toMatchObject({ id: FILE_ID, target: REGISTRATION, name: "acta.pdf", mime: "application/pdf", size: 8 });
    expect(saveChecklistFile).toHaveBeenCalledWith(expect.objectContaining({ itemId: "legal-identity", fieldId: "registration-documents", mime: "application/pdf" }));
    const field = (await import("../src/api/catalogue.js")).loadCatalogue().find((s) => s.items.some((t) => t.id === "legal-identity"))!.items.find((t) => t.id === "legal-identity")!.fields!.find((f) => f.id === "registration-documents")!;
    const byName = await rpc([...authed(), [company()], [], []], "upload_file", { company_id: TENANT_A, target: field.name, filename: "acta2.pdf", content_base64: b64(PDF) });
    expect(JSON.parse(out(byName)).target).toBe(REGISTRATION);
  });

  test("upload_file into a kit slot; a declared type that the bytes contradict is refused", async () => {
    const ok = await rpc([...authed(), [company()], [], [], [{ publicId: "abcdef0123456789" }]], "upload_file", { company_id: TENANT_A, target: "kit:logo-primary", filename: "logo.png", content_base64: b64(PNG), mime: "image/png" });
    expect(JSON.parse(out(ok))).toMatchObject({ id: FILE_ID, target: "kit:logo-primary", name: "logo.png", mime: "image/png", size: 12 });
    const bad = await rpc([...authed(), [company()]], "upload_file", { company_id: TENANT_A, target: "kit:logo-primary", filename: "logo.png", content_base64: b64(PNG), mime: "image/jpeg" });
    expect(bad.json().result.isError).toBe(true);
    expect(out(bad)).toMatch(/not a valid image\/jpeg/);
    const svg = await rpc([...authed(), [company()]], "upload_file", { company_id: TENANT_A, target: "kit:logo-vector", filename: "x.svg", content_base64: b64('<svg xmlns="http://www.w3.org/2000/svg" onclick="x()"/>') });
    expect(out(svg)).toMatch(/SVG is not accepted/);
    const junk = await rpc([...authed(), [company()]], "upload_file", { company_id: TENANT_A, target: "kit:logo-primary", filename: "logo.png", content_base64: "***not base64***" });
    expect(out(junk)).toMatch(/not valid base64/);
  });

  test("a file over the cap is refused", async () => {
    const res = await rpc(authed(), "upload_file", { company_id: TENANT_A, target: "kit:photos", filename: "big.jpg", content_base64: "A".repeat(15_500_000) });
    expect(res.json().result?.isError ?? Boolean(res.json().error)).toBe(true);
    expect(saveChecklistFile).not.toHaveBeenCalled();
  });

  test("a read-only key cannot upload or delete", async () => {
    const up = await rpc(authed(keyRow(["read"])), "upload_file", { company_id: TENANT_A, target: "kit:logo-primary", filename: "logo.png", content_base64: b64(PNG) });
    expect(out(up)).toMatch(/can only read/);
    const del = await rpc(authed(keyRow(["read"])), "delete_file", { company_id: TENANT_A, file_id: FILE_ID });
    expect(out(del)).toMatch(/can only read/);
  });

  test("list_files names each file's target; delete_file removes it with history", async () => {
    const at = new Date("2026-12-12T10:00:00Z");
    const rows = [
      { id: FILE_ID, itemId: "media-kit", fieldId: "logo-primary", name: "logo.png", mime: "image/png", size: 12, createdAt: at },
      { id: "00000000-0000-4000-8000-0000000000f2", itemId: "legal-identity", fieldId: "registration-documents", name: "acta.pdf", mime: "application/pdf", size: 8, createdAt: at },
    ];
    const all = await rpc([...authed(), [company()], rows, [{ publicId: "abcdef0123456789" }]], "list_files", { company_id: TENANT_A });
    expect(JSON.parse(out(all)).map((f: { target: string }) => f.target)).toEqual(["kit:logo-primary", REGISTRATION]);
    const one = await rpc([...authed(), [company()], [company()], [rows[0]], [{ publicId: "abcdef0123456789" }]], "list_files", { company_id: TENANT_A, target: "kit:logo-primary" });
    expect(JSON.parse(out(one))).toEqual([expect.objectContaining({ id: FILE_ID, target: "kit:logo-primary" })]);
    const del = await rpc([...authed(), [company()], [{ ...rows[1], tenantId: TENANT_A, path: "x" }], []], "delete_file", { company_id: TENANT_A, file_id: "00000000-0000-4000-8000-0000000000f2" });
    expect(JSON.parse(out(del))).toEqual({ deleted: "00000000-0000-4000-8000-0000000000f2" });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "file", fieldId: REGISTRATION, oldValue: "acta.pdf", newValue: null })]);
    expect(emit).toHaveBeenCalledWith(TENANT_A, "task.updated", expect.objectContaining({ task: "legal-identity" }));
  });
});

describe("get_task: field types, kit slots and step details", () => {
  test("logo-variants fields say text, kit and their slots; steps come with their details", async () => {
    const res = await api("GET", `/companies/${TENANT_A}/tasks/logo-variants`, [...authed(), [company()], [], [], []]);
    const fields = res.json().fields as { id: string; type: string; kit?: string[]; kitSlot?: string }[];
    expect(fields.find((f) => f.id.endsWith("/square-symbol"))).toMatchObject({ type: "kit", kit: ["logo-symbol"], kitSlot: "logo-symbol" });
    expect(fields.find((f) => f.id.endsWith("/available-variants"))).toMatchObject({ type: "text" });
    expect(fields.find((f) => f.id.endsWith("/available-variants"))?.kitSlot).toBeUndefined();
    const legal = await api("GET", `/companies/${TENANT_A}/tasks/legal-identity`, [...authed(), [company()], [], []]);
    const body = legal.json();
    expect(body.stepDetails.length).toBe(body.steps.length);
    expect(body.stepDetails.join(" ")).toMatch(/founder|parent company/i);
    expect(body.fields.find((f: { id: string }) => f.id === REGISTRATION).type).toBe("file");
  });

  test("get_section fields carry the same type and kitSlot", async () => {
    const res = await api("GET", `/companies/${TENANT_A}/sections/business`, [...authed(), [company()], [], []]);
    const logo = (res.json().tasks as { id: string; fields: { id: string; type: string; kitSlot?: string }[] }[]).find((t) => t.id === "logo-variants")!;
    expect(logo.fields.map((f) => f.type)).toEqual(["kit", "text", "kit", "kit", "kit"]);
  });
});

describe("svgProblem", () => {
  test("accepts plain vector drawing and a data-URI raster", () => {
    expect(svgProblem(Buffer.from(SVG_OK))).toBeNull();
    expect(svgProblem(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,AAAA"/><style>.a{fill:red}</style></svg>'))).toBeNull();
    expect(svgProblem(Buffer.from("<svg/>"))).toBeNull();
  });
});
