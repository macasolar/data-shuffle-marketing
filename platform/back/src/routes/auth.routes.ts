import { eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { RouteOptions } from "../app.js";
import { requireUser } from "../auth/guards.js";
import { verifyPassword } from "../auth/password.js";
import { getDb } from "../db/client.js";
import { users } from "../db/schema.js";
import { AppError } from "../errors.js";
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
      const token = app.jwt.sign({ id: u.id, email: u.email, role: u.role, tenantId: u.tenantId });
      return { token, user: publicUser(u) };
    },
  );

  app.get("/me", { onRequest: requireUser() }, async (req) => {
    const [u] = await getDb().select().from(users).where(eq(users.id, req.auth.id));
    if (!u) throw new AppError(401, "unauthorized", "Usuario inexistente");
    return { user: publicUser(u), tenant: u.tenantId ? ((await tenantById(u.tenantId)) ?? null) : null };
  });
};
