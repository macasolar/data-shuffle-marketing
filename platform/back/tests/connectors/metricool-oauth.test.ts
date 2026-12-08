import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createTokenCipher } from "../../src/connectors/metricool/crypto.js";
import { createMetricoolOAuth } from "../../src/connectors/metricool/oauth.js";
import type { ConnectionRow, ConnectionStore, Scope } from "../../src/connectors/metricool/store.js";
import { TENANT_A, TENANT_B } from "../fakes.js";

const REDIRECT = "https://portal.example/api/connections/metricool/callback";
const AS = "https://auth.example";

class MemoryConnections implements ConnectionStore {
  rows = new Map<string, ConnectionRow>();
  async get(t: string, s: Scope) {
    const r = this.rows.get(`${t}/${s}`);
    return r && structuredClone(r);
  }
  async save(t: string, s: Scope, patch: Partial<ConnectionRow>) {
    const k = `${t}/${s}`;
    this.rows.set(k, { tokenEnc: null, refreshEnc: null, expiresAt: null, clientInfo: null, ...this.rows.get(k), ...structuredClone(patch) });
  }
  async findClient(uri: string) {
    return [...this.rows.values()].find((r) => r.clientInfo?.redirectUri === uri && r.clientInfo.clientEnc)?.clientInfo?.clientEnc;
  }
}

/** Fake Metricool authorization server: discovery, registration and token endpoints. No network. */
function fakeAuthServer(grant: (scope: string) => Record<string, unknown> = () => ({})) {
  const seen = { registrations: 0, tokenRequests: [] as URLSearchParams[] };
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  const fetchFn = async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.startsWith("/.well-known/oauth-protected-resource"))
      return json({ resource: "https://ai.metricool.com/mcp", authorization_servers: [AS] });
    if (url.origin === AS && url.pathname.startsWith("/.well-known/oauth-authorization-server"))
      return json({
        issuer: AS,
        authorization_endpoint: `${AS}/authorize`,
        token_endpoint: `${AS}/token`,
        registration_endpoint: `${AS}/register`,
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: ["mcp:read", "mcp:write"],
      });
    if (url.href === `${AS}/register`) {
      seen.registrations++;
      return json({ client_id: "cid", client_secret: "csecret", ...JSON.parse(String(init?.body)) });
    }
    if (url.href === `${AS}/token`) {
      const body = new URLSearchParams(String(init?.body));
      seen.tokenRequests.push(body);
      const scope = "mcp:read";
      return json({ access_token: `at-${seen.tokenRequests.length}`, token_type: "Bearer", expires_in: 3600, refresh_token: `rt-${seen.tokenRequests.length}`, scope, ...grant(scope) });
    }
    return new Response("not found", { status: 404 });
  };
  return { fetchFn, seen };
}

function setup(grant?: (scope: string) => Record<string, unknown>) {
  const store = new MemoryConnections();
  const cipher = createTokenCipher(randomBytes(32).toString("base64"));
  const server = fakeAuthServer(grant);
  let now = new Date("2026-12-06T15:00:00Z");
  const oauth = createMetricoolOAuth({ store, cipher, fetchFn: server.fetchFn, now: () => now });
  return { store, cipher, server, oauth, tick: (ms: number) => (now = new Date(now.getTime() + ms)) };
}

describe("MetricoolOAuth", () => {
  it("starts with PKCE S256, a state bound to tenant and scope, and one client registration", async () => {
    const { oauth, store, server, cipher } = setup();
    const url = new URL((await oauth.start(TENANT_A, "read", REDIRECT)).authorizeUrl);
    expect(url.origin + url.pathname).toBe(`${AS}/authorize`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toBe("mcp:read");
    expect(url.searchParams.get("client_id")).toBe("cid");
    expect(url.searchParams.get("resource")).toBe("https://ai.metricool.com/mcp");
    expect(url.searchParams.get("state")).toMatch(new RegExp(`^${TENANT_A}\\.read\\.`));
    const row = (await store.get(TENANT_A, "read"))!;
    expect(row.clientInfo!.pending!.stateHash).not.toContain(TENANT_A);
    expect(JSON.parse(cipher.decrypt(row.clientInfo!.clientEnc!)).client_secret).toBe("csecret");
    expect(JSON.stringify(row)).not.toContain("csecret");
    await oauth.start(TENANT_B, "write", REDIRECT);
    expect(server.seen.registrations).toBe(1);
  });

  it("finishes once with the right state and the matching verifier, storing encrypted tokens", async () => {
    const { oauth, store, server, cipher } = setup();
    const url = new URL((await oauth.start(TENANT_A, "read", REDIRECT)).authorizeUrl);
    const state = url.searchParams.get("state")!;
    await expect(oauth.finish({ code: "c", state: `${state}x` }, REDIRECT)).rejects.toThrow(/state/);
    await expect(oauth.finish({ code: "c", state: state.replace(TENANT_A, TENANT_B) }, REDIRECT)).rejects.toThrow(/state/);
    await expect(oauth.finish({ code: "c", state: "garbage" }, REDIRECT)).rejects.toThrow(/state/);

    expect(await oauth.finish({ code: "c", state }, REDIRECT)).toEqual({ tenantId: TENANT_A, scope: "read" });
    const req = server.seen.tokenRequests[0]!;
    const challenge = createHash("sha256").update(req.get("code_verifier")!).digest("base64url");
    expect(challenge).toBe(url.searchParams.get("code_challenge"));
    expect(req.get("code")).toBe("c");
    const row = (await store.get(TENANT_A, "read"))!;
    expect(row.clientInfo!.pending).toBeUndefined();
    expect(row.tokenEnc).not.toContain("at-1");
    expect(cipher.decrypt(row.tokenEnc!)).toBe("at-1");
    expect(cipher.decrypt(row.refreshEnc!)).toBe("rt-1");
    await expect(oauth.finish({ code: "c", state }, REDIRECT)).rejects.toThrow(/state/); // single use
  });

  it("rejects an expired state and a read connection granted write", async () => {
    const a = setup();
    const s1 = new URL((await a.oauth.start(TENANT_A, "read", REDIRECT)).authorizeUrl).searchParams.get("state")!;
    a.tick(11 * 60_000);
    await expect(a.oauth.finish({ code: "c", state: s1 }, REDIRECT)).rejects.toThrow(/expired/);

    const b = setup(() => ({ scope: "mcp:read mcp:write" }));
    const s2 = new URL((await b.oauth.start(TENANT_A, "read", REDIRECT)).authorizeUrl).searchParams.get("state")!;
    await expect(b.oauth.finish({ code: "c", state: s2 }, REDIRECT)).rejects.toThrow(/mcp:write/);
    expect((await b.store.get(TENANT_A, "read"))!.tokenEnc).toBeNull();
  });

  it("a missing scope passes for read only; write needs mcp:write in the answer", async () => {
    const finish = async (scope: "read" | "write", grant: Record<string, unknown>) => {
      const c = setup(() => grant);
      const state = new URL((await c.oauth.start(TENANT_A, scope, REDIRECT)).authorizeUrl).searchParams.get("state")!;
      return c.oauth.finish({ code: "c", state }, REDIRECT);
    };
    await expect(finish("read", { scope: undefined })).resolves.toEqual({ tenantId: TENANT_A, scope: "read" });
    await expect(finish("write", { scope: undefined })).rejects.toThrow(/did not grant mcp:write/);
    await expect(finish("write", { scope: "mcp:read" })).rejects.toThrow(/did not grant mcp:write/);
    await expect(finish("write", { scope: "mcp:read mcp:write" })).resolves.toEqual({ tenantId: TENANT_A, scope: "write" });
  });

  it("refreshes the access token shortly before it expires", async () => {
    const { oauth, server, tick, store, cipher } = setup();
    await expect(oauth.accessToken(TENANT_A, "read")).rejects.toThrow(/not connected/);
    const state = new URL((await oauth.start(TENANT_A, "read", REDIRECT)).authorizeUrl).searchParams.get("state")!;
    await oauth.finish({ code: "c", state }, REDIRECT);
    expect(await oauth.accessToken(TENANT_A, "read")).toBe("at-1");
    tick(3600_000 - 30_000);
    expect(await oauth.accessToken(TENANT_A, "read")).toBe("at-2");
    expect(server.seen.tokenRequests[1]!.get("grant_type")).toBe("refresh_token");
    expect(server.seen.tokenRequests[1]!.get("refresh_token")).toBe("rt-1");
    expect(cipher.decrypt((await store.get(TENANT_A, "read"))!.tokenEnc!)).toBe("at-2");
  });
});
