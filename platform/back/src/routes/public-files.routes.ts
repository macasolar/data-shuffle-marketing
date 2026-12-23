// Public, login-free links to images marked public (see media/public-files.ts). Registered at the origin root, not under /api.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { config } from "../config.js";
import { findPublicFile } from "../media/public-files.js";

const id = z.string().regex(/^[a-z0-9-]{1,80}$/);
const base = { publicId: z.string().regex(/^[a-z0-9]{8,64}$/), itemId: id, fieldId: id };

export const publicFileRoutes: FastifyPluginAsyncZod = async (app) => {
  const serve = (cache: string) => async (req: { params: { publicId: string; itemId: string; fieldId: string; fileId?: string } }, reply: import("fastify").FastifyReply) => {
    const { publicId, itemId, fieldId, fileId } = req.params;
    const row = await findPublicFile(publicId, itemId, fieldId, fileId);
    const bytes = row && (await readFile(join(config.UPLOADS_DIR, row.path)).catch(() => null));
    if (!row || !bytes) return reply.code(404).send({ error: { code: "not_found", message: "Not found" } });
    return reply
      .type(row.mime)
      .header("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(row.name)}`)
      .header("x-content-type-options", "nosniff")
      // An SVG opened directly must not run anything; as an <img> it renders normally.
      .header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      .header("access-control-allow-origin", "*")
      .header("cross-origin-resource-policy", "cross-origin")
      .header("cache-control", cache)
      .send(bytes);
  };
  // The file name is decoration (extension, readability); it is not matched.
  app.get("/f/:publicId/:itemId/:fieldId/:name", { schema: { params: z.object({ ...base, name: z.string() }) } }, serve("public, max-age=300"));
  app.get("/f/:publicId/:itemId/:fieldId/:fileId/:name", { schema: { params: z.object({ ...base, fileId: z.uuid(), name: z.string() }) } }, serve("public, max-age=31536000, immutable"));
};
