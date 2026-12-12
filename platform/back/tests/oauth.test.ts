// The OAuth server for the MCP connector. No database: db/client.js answers each awaited query with the next
// queued result (same trick as public-api.test.ts), so each test queues exactly what its route asks.
import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const results: unknown[][] = [];
const chain: object = new Proxy(function () {}, {
  get: (_t, prop) =>
    prop === "then"
      ? (ok: (v: unknown) => void, fail: (e: unknown) => void) => {
          const next = results.shift();
          return next ? ok(next) : fail(new Error("no queued result for this query"));
        }
      : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));

const { buildApp } = await import("../src/app.js");
const { makeDeps } = await import("./fakes.js");

const CLIENT = "00000000-0000-4000-8000-0000000000c1";
const USER = "00000000-0000-4000-8000-0000000000u1";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(50);
const challenge = createHash("sha256").update(VERIFIER).digest("base64url");
const client = { id: CLIENT, name: "Claude", redirectUris: [REDIRECT], createdAt: new Date() };
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100 };
const plan = (mcp: boolean) => ({ id: "pro", name: "Pro", priceUsd: 15, limits: { ...limits, mcp }, status: "active", periodEnd: null });

let app: FastifyInstance;
let jwt: string;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
  jwt = app.jwt.sign({ id: USER, email: "a@example.com", role: "member", tenantId: null });
});
afterAll(() => app.close());
beforeEach(() => void results.splice(0));

const call = (method: "GET" | "POST" | "DELETE", url: string, queued: unknown[][] = [], payload?: object, headers: Record<string, string> = {}) => {
  results.splice(0); // a call that fails before its queries must not leave results for the next
  results.push(...queued);
  return app.inject({ method, url, payload, headers });
};
const q = (over: Record<string, string> = {}) =>
  new URLSearchParams({ client_id: CLIENT, redirect_uri: REDIRECT, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "xyz", ...over });
const code = { clientId: CLIENT, userId: USER, redirectUri: REDIRECT, codeChallenge: challenge, companyIds: null, expiresAt: new Date(Date.now() + 60_000) };
const tokenBody = (over: Record<string, string> = {}) => ({ grant_type: "authorization_code", code: "c", client_id: CLIENT, redirect_uri: REDIRECT, code_verifier: VERIFIER, ...over });

describe("discovery", () => {
  test("metadata documents at the root and under /api, with the issuer from the request", async () => {
    for (const prefix of ["", "/api"]) {
      const rs = (await call("GET", `${prefix}/.well-known/oauth-protected-resource/api/mcp`)).json();
      expect(rs.resource).toMatch(/^http:\/\/localhost(:\d+)?\/api\/mcp$/);
      const as = (await call("GET", `${prefix}/.well-known/oauth-authorization-server`)).json();
      expect(as.token_endpoint).toBe(`${as.issuer}/api/oauth/token`);
      expect(rs.authorization_servers).toEqual([as.issuer]);
      expect(as.code_challenge_methods_supported).toEqual(["S256"]);
      expect(as.registration_endpoint).toBe(`${as.issuer}/api/oauth/register`);
    }
  });

  test("a 401 from the MCP server points at the resource metadata", async () => {
    for (const method of ["POST", "GET"] as const) {
      const res = await call(method, "/api/mcp");
      expect(res.statusCode).toBe(401);
      expect(res.headers["www-authenticate"]).toMatch(/^Bearer resource_metadata="http:\/\/localhost(:\d+)?\/.well-known\/oauth-protected-resource\/api\/mcp"$/);
    }
  });
});

describe("register and authorize", () => {
  test("registers a public client; refuses plain http and bad URIs", async () => {
    const ok = await call("POST", "/api/oauth/register", [[client]], { client_name: "Claude", redirect_uris: [REDIRECT] });
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ client_id: CLIENT, token_endpoint_auth_method: "none" });
    for (const uri of ["http://evil.example/cb", "not a url", "https://x.example/cb#frag"]) {
      expect((await call("POST", "/api/oauth/register", [], { redirect_uris: [uri] })).statusCode).toBe(400);
    }
    expect((await call("POST", "/api/oauth/register", [[client]], { redirect_uris: ["http://127.0.0.1:8123/cb"] })).statusCode).toBe(201);
  });

  test("a valid request redirects to the portal's /conectar page", async () => {
    const res = await call("GET", `/api/oauth/authorize?${q()}`, [[client]]);
    expect(res.statusCode).toBe(302);
    const to = new URL(res.headers.location as string);
    expect(to.pathname).toBe("/conectar");
    expect(Object.fromEntries(to.searchParams)).toMatchObject({ client_id: CLIENT, redirect_uri: REDIRECT, code_challenge: challenge, state: "xyz", app: "Claude" });
  });

  test("rejects an unknown redirect_uri, plain PKCE, a bad response_type and no challenge", async () => {
    expect((await call("GET", `/api/oauth/authorize?${q({ redirect_uri: "https://evil.example/cb" })}`, [[client]])).statusCode).toBe(400);
    expect((await call("GET", `/api/oauth/authorize?${q({ code_challenge_method: "plain" })}`, [[client]])).statusCode).toBe(400);
    expect((await call("GET", `/api/oauth/authorize?${q({ response_type: "token" })}`, [[client]])).statusCode).toBe(400);
    expect((await call("GET", `/api/oauth/authorize?${q({ code_challenge: "short" })}`, [[client]])).statusCode).toBe(400);
    expect((await call("GET", `/api/oauth/authorize?${q()}`, [[]])).statusCode).toBe(400); // unknown client
  });

  test("approve needs a session and a plan with MCP, and returns the redirect with a code", async () => {
    const body = { client_id: CLIENT, redirect_uri: REDIRECT, code_challenge: challenge, state: "xyz" };
    const h = { authorization: `Bearer ${jwt}` };
    expect((await call("POST", "/api/oauth/authorize/approve", [], body)).statusCode).toBe(401);
    const no = await call("POST", "/api/oauth/authorize/approve", [[client], [plan(false)]], body, h);
    expect(no.statusCode).toBe(402);
    const res = await call("POST", "/api/oauth/authorize/approve", [[client], [plan(true)], []], body, h);
    expect(res.statusCode, res.body).toBe(200);
    const u = new URL(res.json().redirectUrl);
    expect(u.origin + u.pathname).toBe(REDIRECT);
    expect(u.searchParams.get("state")).toBe("xyz");
    expect(u.searchParams.get("code")).toHaveLength(43);
  });
});

describe("token", () => {
  test("exchanges a code with the right verifier, form-encoded or JSON", async () => {
    results.push([code], [{ name: "Claude" }], [{ id: "k1" }], []);
    const res = await app.inject({ method: "POST", url: "/api/oauth/token", headers: { "content-type": "application/x-www-form-urlencoded" }, payload: new URLSearchParams(tokenBody()).toString() });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "read" });
    expect(res.json().access_token).toMatch(/^dsk_live_\S+$/);
    expect(res.json().refresh_token).toBeTruthy();
    const json = await call("POST", "/api/oauth/token", [[code], [{ name: "Claude" }], [{ id: "k1" }], []], tokenBody());
    expect(json.statusCode).toBe(200);
  });

  test("a wrong verifier, a used or expired code and another redirect_uri are invalid_grant", async () => {
    for (const [row, over] of [
      [code, { code_verifier: "w".repeat(50) }],
      [undefined, {}],
      [{ ...code, expiresAt: new Date(Date.now() - 1) }, {}],
      [code, { redirect_uri: "https://evil.example/cb" }],
      [code, { client_id: "00000000-0000-4000-8000-0000000000c2" }],
    ] as const) {
      const res = await call("POST", "/api/oauth/token", [row ? [row] : []], tokenBody(over));
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe("invalid_grant");
    }
  });

  test("a refresh token rotates: new pair back, the old key revoked; a revoked or unknown one fails", async () => {
    const conn = { id: "n1", clientId: CLIENT, userId: USER, companyIds: null, apiKeyId: "k0" };
    const ok = await call("POST", "/api/oauth/token", [[conn], [{ name: "Claude" }], [], [{ id: "k1" }], []], { grant_type: "refresh_token", refresh_token: "r1" });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().access_token).toMatch(/^dsk_live_/);
    expect(ok.json().refresh_token).not.toBe("r1");
    const gone = await call("POST", "/api/oauth/token", [[]], { grant_type: "refresh_token", refresh_token: "r1" });
    expect(gone.statusCode).toBe(400);
    expect(gone.json().error).toBe("invalid_grant");
    expect((await call("POST", "/api/oauth/token", [], { grant_type: "password" })).json().error).toBe("unsupported_grant_type");
  });
});

describe("connections", () => {
  test("lists and disconnects; an unknown one is 404", async () => {
    const auth = { authorization: `Bearer ${jwt}` };
    const list = await call("GET", "/api/oauth/connections", [[{ id: "n1", name: "Claude", companyIds: null }]], undefined, auth);
    expect(list.json()).toHaveLength(1);
    expect((await call("DELETE", "/api/oauth/connections/00000000-0000-4000-8000-0000000000a1", [[{ apiKeyId: "k1" }], []], undefined, auth)).statusCode).toBe(204);
    expect((await call("DELETE", "/api/oauth/connections/00000000-0000-4000-8000-0000000000a1", [[]], undefined, auth)).statusCode).toBe(404);
  });
});
