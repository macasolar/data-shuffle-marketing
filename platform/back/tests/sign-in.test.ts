// Sign in with Google / Microsoft: start, callback (state, PKCE, id_token claims, linking rules), one-time code, set password.
// No database: db/client.js answers each awaited query with the next queued result. The provider's token endpoint is a stubbed fetch.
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
vi.mock("../src/config.js", async (orig) => {
  const m = await orig<typeof import("../src/config.js")>();
  return { ...m, config: { ...m.config, PUBLIC_URL: "https://app.test", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsecret", MICROSOFT_CLIENT_ID: "mid", MICROSOFT_CLIENT_SECRET: "msecret", SIGNUP_MAX_USERS: 10 } };
});

process.env.AUTH_RATE_LIMIT = "1000"; // many sign-in requests from one test client
const { buildApp } = await import("../src/app.js");
const { makeDeps } = await import("./fakes.js");
const { claimsOf, sealState } = await import("../src/routes/sign-in.routes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const user = (over: Record<string, unknown> = {}) => ({ id: U, tenantId: null, email: "ana@example.com", passwordHash: null, role: "member", createdAt: new Date(), ...over });
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (over: Record<string, unknown> = {}) => `${b64({ alg: "RS256" })}.${b64({ iss: "https://accounts.google.com", aud: "gid", exp: Math.floor(Date.now() / 1000) + 600, nonce: "N", sub: "g-1", email: "ana@example.com", email_verified: true, ...over })}.sig`;
const state = (over: Record<string, unknown> = {}) => sealState({ p: "google", s: "S", n: "N", v: "V", next: "/connect?x=1", lang: "en", exp: Date.now() + 60_000, ...over } as Parameters<typeof sealState>[0]);
const tokenEndpoint = (body: object, ok = true) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 400 })));

let app: FastifyInstance;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real-test-secret-not-real" });
  await app.ready();
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  inserts.splice(0);
  vi.unstubAllGlobals();
});

const callback = (cookie: string, query = "code=C&state=S") => app.inject({ method: "GET", url: `/api/auth/google/callback?${query}`, headers: { cookie: `other=1; dsm_signin=${cookie}` } });
const loginParams = (location: string) => new URL(location).searchParams;

describe("providers and start", () => {
  test("configured providers are listed; an unknown one is refused", async () => {
    expect((await app.inject({ method: "GET", url: "/api/auth/providers" })).json()).toEqual({ providers: ["google", "microsoft"] });
    expect((await app.inject({ method: "GET", url: "/api/auth/apple/start" })).statusCode).toBe(400);
  });

  test("start redirects to Google with PKCE S256, state, nonce and our callback, and sets an HttpOnly cookie", async () => {
    const res = await app.inject({ method: "GET", url: "/api/auth/google/start?next=/connect&lang=es" });
    expect(res.statusCode).toBe(302);
    const to = new URL(res.headers.location as string);
    expect(to.origin + to.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(to.searchParams)).toMatchObject({ client_id: "gid", response_type: "code", redirect_uri: "https://app.test/api/auth/google/callback", scope: "openid email profile", code_challenge_method: "S256" });
    expect(to.searchParams.get("state")).toMatch(/^[\w-]{40,}$/);
    expect(res.headers["set-cookie"]).toMatch(/^dsm_signin=[\w-]+\.[\w-]+; Path=\/api\/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/);
  });
});

describe("callback", () => {
  test("a new Google account creates a member with no password, linked by subject; the code is exchanged once", async () => {
    tokenEndpoint({ id_token: idToken() });
    results.push([], [], [{ n: 0 }], [user()], [], []); // identity, email, member count, insert user, insert identity, companies
    const res = await callback(state());
    expect(res.statusCode).toBe(302);
    const q = loginParams(res.headers.location as string);
    expect(q.get("next")).toBe("/connect?x=1");
    expect(q.get("lang")).toBe("en");
    expect(res.headers["set-cookie"]).toMatch(/Max-Age=0/);
    expect(inserts[0]![0]).toMatchObject({ email: "ana@example.com", passwordHash: null, role: "member" });
    expect(inserts[1]![0]).toMatchObject({ userId: U, provider: "google", subject: "g-1" });
    const sent = new URLSearchParams((vi.mocked(fetch).mock.calls[0]![1]!.body as URLSearchParams).toString());
    expect(Object.fromEntries(sent)).toMatchObject({ grant_type: "authorization_code", code: "C", code_verifier: "V", client_secret: "gsecret", redirect_uri: "https://app.test/api/auth/google/callback" });

    const code = q.get("code")!;
    const ok = await app.inject({ method: "POST", url: "/api/auth/exchange", payload: { code } });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(app.jwt.verify<{ id: string }>(ok.json().token).id).toBe(U);
    expect((await app.inject({ method: "POST", url: "/api/auth/exchange", payload: { code } })).json().error.code).toBe("invalid_code");
  });

  test("an existing password account is linked only when Google verified the email", async () => {
    tokenEndpoint({ id_token: idToken() });
    results.push([], [user({ passwordHash: "scrypt:x" })], [], []);
    const linked = loginParams((await callback(state())).headers.location as string);
    expect(linked.get("code")).toBeTruthy();
    expect(inserts[0]![0]).toMatchObject({ userId: U, provider: "google", subject: "g-1" });

    inserts.splice(0);
    tokenEndpoint({ id_token: idToken({ email_verified: false }) });
    results.push([], [user({ passwordHash: "scrypt:x" })]);
    expect(loginParams((await callback(state())).headers.location as string).get("oauth_error")).toBe("email_taken");
    expect(inserts).toHaveLength(0);
  });

  test("a wrong state, a missing cookie, a provider error or a failed token exchange never signs in", async () => {
    expect(loginParams((await callback(state(), "code=C&state=other")).headers.location as string).get("oauth_error")).toBe("expired");
    expect(loginParams((await app.inject({ method: "GET", url: "/api/auth/google/callback?code=C&state=S" })).headers.location as string).get("oauth_error")).toBe("expired");
    expect(loginParams((await callback(state({ exp: Date.now() - 1 }))).headers.location as string).get("oauth_error")).toBe("expired");
    expect(loginParams((await callback(`${state().split(".")[0]}.forged`)).headers.location as string).get("oauth_error")).toBe("expired");
    expect(loginParams((await callback(state(), "error=access_denied")).headers.location as string).get("oauth_error")).toBe("denied");
    tokenEndpoint({ error: "invalid_grant" }, false);
    expect(loginParams((await callback(state())).headers.location as string).get("oauth_error")).toBe("invalid");
  });

  test("the sign-up cap applies to new accounts", async () => {
    tokenEndpoint({ id_token: idToken() });
    results.push([], [], [{ n: 10 }]);
    expect(loginParams((await callback(state())).headers.location as string).get("oauth_error")).toBe("signup_closed");
  });
});

describe("id_token claims", () => {
  test("issuer, audience, expiry and nonce are checked", () => {
    expect(claimsOf("google", idToken(), "N").sub).toBe("g-1");
    for (const bad of [{ iss: "https://evil.example" }, { aud: "someone-else" }, { exp: 1 }, { nonce: "other" }, { sub: undefined }]) expect(() => claimsOf("google", idToken(bad), "N")).toThrow();
  });
});

describe("Microsoft", () => {
  const WORK = "11111111-2222-4333-8444-555555555555";
  const ms = (over: Record<string, unknown> = {}) => idToken({ iss: `https://login.microsoftonline.com/${WORK}/v2.0`, tid: WORK, aud: "mid", email_verified: undefined, sub: "m-1", ...over });
  test("the issuer must be the token's own tenant (/common has no fixed issuer)", () => {
    expect(claimsOf("microsoft", ms(), "N").sub).toBe("m-1");
    expect(() => claimsOf("microsoft", ms({ tid: "99999999-2222-4333-8444-555555555555" }), "N")).toThrow();
    expect(() => claimsOf("microsoft", ms({ tid: undefined }), "N")).toThrow();
  });
  test("a personal Microsoft account never links to an existing account by email", async () => {
    const PERSONAL = "9188040d-6c67-4c5b-b112-36a304b66dad";
    tokenEndpoint({ id_token: ms({ tid: PERSONAL, iss: `https://login.microsoftonline.com/${PERSONAL}/v2.0` }) });
    results.push([], [user({ passwordHash: "scrypt:x" })]);
    const res = await app.inject({ method: "GET", url: "/api/auth/microsoft/callback?code=C&state=S", headers: { cookie: `dsm_signin=${state({ p: "microsoft" })}` } });
    expect(res.statusCode, res.body).toBe(302);
    expect(loginParams(res.headers.location as string).get("oauth_error")).toBe("email_taken");
    expect(inserts).toHaveLength(0);
  });
});

describe("set or change the password", () => {
  const member = () => ({ authorization: `Bearer ${app.jwt.sign({ id: U, email: "ana@example.com", role: "member", tenantId: null })}` });
  test("an account without a password sets one; with one, the current password is required", async () => {
    results.push([user()], []);
    expect((await app.inject({ method: "POST", url: "/api/me/password", headers: member(), payload: { password: "a-long-password" } })).statusCode).toBe(204);
    const { hashPassword } = await import("../src/auth/password.js");
    results.push([user({ passwordHash: await hashPassword("old-password-1") })]);
    expect((await app.inject({ method: "POST", url: "/api/me/password", headers: member(), payload: { current: "wrong", password: "a-long-password" } })).json().error.code).toBe("wrong_password");
  });
});
