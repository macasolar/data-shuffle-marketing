import { count, eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { isMember, PRESENCE_ROLES, requireRole } from "../auth/guards.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { users } from "../db/schema.js";
import { AppError, conflictOnUnique } from "../errors.js";
import { companiesOf, signFor } from "./companies.routes.js";
import { publicUser, tenantById } from "./shared.js";

// Compared against when the email is unknown, so a miss takes as long as a wrong password.
// Same parameters as a real hash, so an unknown email takes as long as a known one.
const DUMMY_HASH = "scrypt:32768:8:1:00000000000000000000000000000000:" + "0".repeat(128);

export const authRoutes: FastifyPluginAsyncZod<RouteOptions> = async (app) => {
  app.post(
    "/auth/login",
    {
      config: { rateLimit: { max: Number(process.env.AUTH_RATE_LIMIT ?? 10), timeWindow: "1 minute" } },
      schema: { body: z.object({ email: z.email(), password: z.string().min(1).max(200) }) },
    },
    async (req) => {
      const [u] = await getDb().select().from(users).where(eq(users.email, req.body.email.toLowerCase()));
      const ok = await verifyPassword(req.body.password, u?.passwordHash ?? DUMMY_HASH);
      if (!u || !ok) throw new AppError(401, "invalid_credentials", "Correo o contraseña incorrectos");
      // A member starts in their first company (or none yet); everyone else in their own tenant.
      const tenantId = u.role === "member" ? ((await companiesOf(u.id))[0]?.id ?? null) : u.tenantId;
      const token = signFor(app, u, tenantId);
      return { token, user: publicUser(u) };
    },
  );

  // Public sign-up from the landing page: a member with no company yet; the portal then asks for the first one.
  app.post(
    "/auth/signup",
    {
      config: { rateLimit: { max: Number(process.env.AUTH_RATE_LIMIT ?? 10), timeWindow: "1 minute" } },
      schema: {
        body: z.object({
          email: z.email(),
          password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200),
          human: z.literal(true, "Marca la casilla para confirmar que eres una persona"),
          // Honeypot: hidden from people, filled by simple bots.
          website: z.string().max(0, "No se pudo crear la cuenta").optional(),
        }),
      },
    },
    async (req, reply) => {
      // shortcut: count then insert can overshoot by a few under concurrent sign-ups; fine for a soft cap.
      const [n] = await getDb().select({ n: count() }).from(users).where(eq(users.role, "member"));
      if ((n?.n ?? 0) >= config.SIGNUP_MAX_USERS) {
        throw new AppError(403, "signup_closed", "Por ahora no hay cupos para cuentas nuevas. Escríbenos y te avisamos cuando abramos más.");
      }
      const [u] = await getDb()
        .insert(users)
        .values({ tenantId: null, email: req.body.email.toLowerCase(), passwordHash: await hashPassword(req.body.password), role: "member" })
        .returning()
        .catch((e) => conflictOnUnique(e, "Ya hay una cuenta con ese correo. Entra con ella."));
      return reply.code(201).send({ token: signFor(app, u!, null), user: publicUser(u!) });
    },
  );

  app.get("/me", { onRequest: requireRole(...PRESENCE_ROLES) }, async (req) => {
    const [u] = await getDb().select().from(users).where(eq(users.id, req.auth.id));
    if (!u) throw new AppError(401, "unauthorized", "Usuario inexistente");
    // The company in scope is the token's: for a member, the one last switched to.
    const tenantId = req.auth.tenantId;
    const tenant = tenantId ? ((await tenantById(tenantId)) ?? null) : null;
    return { user: publicUser(u), tenant, hasPassword: !!u.passwordHash, ...(isMember(req.auth) && { companies: await companiesOf(u.id) }) };
  });
};
