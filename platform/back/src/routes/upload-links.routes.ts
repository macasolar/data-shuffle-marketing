// PUT /api/uploads/:token: the raw bytes of a file for a link made by create_upload_url. The token is the only credential.
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { redeemUpload } from "../api/uploads.js";
import { englishErrors } from "../api/english.js";
import { MAX_FILE_BYTES } from "../media/checklist-files.js";

export const uploadLinkRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook("onSend", englishErrors);
  // Any content type is the file itself (curl --data-binary / -T), not JSON.
  app.addContentTypeParser("*", { parseAs: "buffer", bodyLimit: MAX_FILE_BYTES }, (_req, body, done) => done(null, body));
  app.put(
    "/uploads/:token",
    { schema: { hide: true, params: z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/) }) }, bodyLimit: MAX_FILE_BYTES, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const header = String(req.headers["content-type"] ?? "").split(";")[0]!.trim();
      return reply.code(201).send(await redeemUpload(req.params.token, body, header));
    },
  );
};
