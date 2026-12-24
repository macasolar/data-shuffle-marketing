// Sign in with Google or Microsoft (OpenID Connect, code flow with PKCE). Each provider is on only when its client id
// and secret are set. The browser gets its session JWT through a one-time code exchanged by POST, never in the URL.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { PRESENCE_ROLES, requireRole } from "../auth/guards.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { identities, SIGN_IN_PROVIDERS, users } from "../db/schema.js";
import { AppError } from "../errors.js";
import { companiesOf, signFor } from "./companies.routes.js";
import { baseUrl } from "./oauth.routes.js";
import { publicUser } from "./shared.js";

type Provider = (typeof SIGN_IN_PROVIDERS)[number];
type Claims = { iss?: string; aud?: string | string[]; exp?: number; nonce?: string; sub?: string; tid?: string; email?: string; email_verified?: boolean; preferred_username?: string };

const MS_PERSONAL_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";
const PROVIDERS = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    id: () => config.GOOGLE_CLIENT_ID,
    secret: () => config.GOOGLE_CLIENT_SECRET,
    issuerOk: (c: Claims) => c.iss === "https://accounts.google.com" || c.iss === "accounts.google.com",
    // Google says whether it verified the address; only then may it link to an existing account.
    verifiedEmail: (c: Claims) => (c.email_verified === true && c.email ? c.email : null),
  },
  microsoft: {
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    id: () => config.MICROSOFT_CLIENT_ID,
    secret: () => config.MICROSOFT_CLIENT_SECRET,
    // /common has no fixed issuer: it must be the token's own tenant.
    issuerOk: (c: Claims) => !!c.tid && c.iss === `https://login.microsoftonline.com/${c.tid}/v2.0`,
    // Microsoft does not vouch for the address of a personal account; a work account's email is the tenant's.
    verifiedEmail: (c: Claims) => (c.tid && c.tid !== MS_PERSONAL_TENANT && c.email ? c.email : null),
  },
} satisfies Record<Provider, unknown>;

export const enabledProviders = () => SIGN_IN_PROVIDERS.filter((p) => PROVIDERS[p].id() && PROVIDERS[p].secret());

const COOKIE = "dsm_signin";
const STATE_MINUTES = 10;
const CODE_SECONDS = 60;
const b64 = (b: Buffer) => b.toString("base64url");
const rand = () => b64(randomBytes(32));
// A key per process: a sign-in started before a restart just has to start again (it lives 10 minutes anyway).
const KEY = randomBytes(32);
const secret = () => KEY;

type State = { p: Provider; s: string; n: string; v: string; next: string; lang: string; exp: number };
/** The flow's secrets live in an HMAC-signed, HttpOnly cookie, bound to this browser; nothing is stored server-side. */
export const sealState = (st: State) => {
  const body = b64(Buffer.from(JSON.stringify(st)));
  return `${body}.${b64(createHmac("sha256", secret()).update(body).digest())}`;
};
export function openState(v: string | undefined): State | null {
  const [body, mac] = (v ?? "").split(".");
  if (!body || !mac) return null;
  const want = createHmac("sha256", secret()).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const st = JSON.parse(Buffer.from(body, "base64url").toString()) as State;
  return st.exp > Date.now() ? st : null;
}
const cookieOf = (header: string | undefined) => header?.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
const setCookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

// shortcut: one-time codes live in this process for 60 s; a restart mid-sign-in means signing in again. Move to the DB if the back ever runs as several instances.
const codes = new Map<string, { token: string; user: ReturnType<typeof publicUser>; exp: number }>();
const issueCode = (token: string, user: ReturnType<typeof publicUser>) => {
  for (const [k, c] of codes) if (c.exp < Date.now()) codes.delete(k);
  const code = rand();
  codes.set(code, { token, user, exp: Date.now() + CODE_SECONDS * 1000 });
  return code;
};

/** The id_token comes straight from the provider's token endpoint over TLS with our secret, so its claims are checked, not its signature (OpenID Connect Core 3.1.3.7). */
export function claimsOf(provider: Provider, idToken: string, nonce: string): Claims & { sub: string } {
  const c = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString() || "{}") as Claims;
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!PROVIDERS[provider].issuerOk(c) || !aud.includes(PROVIDERS[provider].id()) || !c.exp || c.exp * 1000 < Date.now() || c.nonce !== nonce || !c.sub) throw new AppError(400, "oauth_invalid", "invalid id_token");
  return c as Claims & { sub: string };
}

/** The user behind a provider account: the linked one, else an existing account with the same verified email, else a new member. */
async function userFor(provider: Provider, c: Claims & { sub: string }) {
  const db = getDb();
  const [linked] = await db.select({ u: users }).from(identities).innerJoin(users, eq(users.id, identities.userId)).where(and(eq(identities.provider, provider), eq(identities.subject, c.sub)));
  if (linked) return linked.u;
  const email = (c.email ?? c.preferred_username ?? "").toLowerCase();
  if (!email.includes("@")) throw new AppError(400, "oauth_no_email", "no email");
  const [existing] = await db.select().from(users).where(eq(users.email, email));
  if (existing) {
    if (PROVIDERS[provider].verifiedEmail(c)?.toLowerCase() !== email) throw new AppError(409, "oauth_email_taken", "email taken");
    await db.insert(identities).values({ userId: existing.id, provider, subject: c.sub, email }).onConflictDoNothing();
    return existing;
  }
  // shortcut: count then insert can overshoot by a few under concurrent sign-ups; fine for a soft cap (same as /auth/signup).
  const [n] = await db.select({ n: count() }).from(users).where(eq(users.role, "member"));
  if ((n?.n ?? 0) >= config.SIGNUP_MAX_USERS) throw new AppError(403, "signup_closed", "signup closed");
  return db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ tenantId: null, email, passwordHash: null, role: "member" }).returning();
    await tx.insert(identities).values({ userId: u!.id, provider, subject: c.sub, email });
    return u!;
  });
}

const providerParams = z.object({ provider: z.enum(SIGN_IN_PROVIDERS) });
const limited = { config: { rateLimit: { max: Number(process.env.AUTH_RATE_LIMIT ?? 10), timeWindow: "1 minute" } } };

export const signInRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  app.get("/auth/providers", async () => ({ providers: enabledProviders() }));

  app.get("/auth/:provider/start", { ...limited, schema: { params: providerParams, querystring: z.object({ next: z.string().max(500).optional(), lang: z.enum(["en", "es"]).optional() }) } }, async (req, reply) => {
    const p = PROVIDERS[req.params.provider];
    if (!enabledProviders().includes(req.params.provider)) throw new AppError(404, "not_found", "provider not enabled");
    const st: State = { p: req.params.provider, s: rand(), n: rand(), v: rand(), next: req.query.next ?? "", lang: req.query.lang ?? "", exp: Date.now() + STATE_MINUTES * 60_000 };
    const q = new URLSearchParams({
      client_id: p.id()!,
      response_type: "code",
      redirect_uri: `${baseUrl(req)}/api/auth/${st.p}/callback`,
      scope: "openid email profile",
      state: st.s,
      nonce: st.n,
      code_challenge: b64(createHash("sha256").update(st.v).digest()),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    return reply.header("set-cookie", setCookie(sealState(st), STATE_MINUTES * 60)).redirect(`${p.authorize}?${q}`, 302);
  });

  app.get("/auth/:provider/callback", { ...limited, schema: { params: providerParams, querystring: z.object({ code: z.string().max(4000).optional(), state: z.string().max(200).optional(), error: z.string().max(200).optional() }) } }, async (req, reply) => {
    const st = openState(cookieOf(req.headers.cookie));
    const back = (params: Record<string, string>) => {
      const q = new URLSearchParams({ ...params, ...(st?.next && { next: st.next }), ...(st?.lang && { lang: st.lang }) });
      return reply.header("set-cookie", setCookie("", 0)).redirect(`${baseUrl(req)}/login?${q}`, 302);
    };
    if (req.query.error) return back({ oauth_error: "denied" });
    if (!st || st.p !== req.params.provider || !req.query.state || req.query.state !== st.s || !req.query.code) return back({ oauth_error: "expired" });
    const p = PROVIDERS[st.p];
    try {
      const res = await fetch(p.token, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({ grant_type: "authorization_code", code: req.query.code, redirect_uri: `${baseUrl(req)}/api/auth/${st.p}/callback`, client_id: p.id()!, client_secret: p.secret()!, code_verifier: st.v }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id_token?: string };
      if (!res.ok || !body.id_token) throw new AppError(400, "oauth_invalid", "token exchange failed");
      const u = await userFor(st.p, claimsOf(st.p, body.id_token, st.n));
      const tenantId = u.role === "member" ? ((await companiesOf(u.id))[0]?.id ?? null) : u.tenantId;
      return back({ code: issueCode(signFor(app, u, tenantId), publicUser(u)) });
    } catch (e) {
      const code = e instanceof AppError ? e.code.replace(/^oauth_/, "") : "failed";
      if (!(e instanceof AppError)) req.log.error({ err: e }, "sign-in callback failed");
      return back({ oauth_error: code });
    }
  });

  app.post("/auth/exchange", { ...limited, schema: { body: z.object({ code: z.string().min(20).max(100) }) } }, async (req) => {
    const c = codes.get(req.body.code);
    codes.delete(req.body.code);
    if (!c || c.exp < Date.now()) throw new AppError(400, "invalid_code", "Este enlace para entrar venció. Entra de nuevo.");
    return { token: c.token, user: c.user };
  });

  // Set a password (accounts made with Google or Microsoft have none) or change it (the current one is required).
  app.post(
    "/me/password",
    { onRequest: requireRole(...PRESENCE_ROLES), ...limited, schema: { body: z.object({ current: z.string().max(200).optional(), password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200) }) } },
    async (req, reply) => {
      const [u] = await getDb().select().from(users).where(eq(users.id, req.auth.id));
      if (!u) throw new AppError(401, "unauthorized", "Usuario inexistente");
      if (u.passwordHash && !(await verifyPassword(req.body.current ?? "", u.passwordHash))) throw new AppError(400, "wrong_password", "La contraseña actual no es correcta");
      await getDb().update(users).set({ passwordHash: await hashPassword(req.body.password) }).where(eq(users.id, u.id));
      return reply.code(204).send();
    },
  );
};
