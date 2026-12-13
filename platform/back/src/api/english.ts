// The public API (/api/v1, /api/mcp) answers in English; the portal keeps the shared Spanish messages.
import type { FastifyReply, FastifyRequest } from "fastify";

export const ENGLISH_ERRORS: Record<string, string> = {
  unauthorized: "Invalid, expired or revoked API key or token.",
  plan_limit: "Your plan does not include this. Upgrade your plan to use it.",
  quota_exceeded: "Daily request limit of your plan reached. Try again tomorrow or upgrade your plan.",
  rate_limited: "Too many requests. Wait a minute and try again.",
  not_found: "Not found, or not reachable with this key.",
  forbidden: "Not allowed.",
  owner_required: "Only the owners of the company can restore a version.",
  too_many_versions: "The company already has the maximum number of saved versions (200).",
  insufficient_scope: "This key or connection can only read. Use one with write access.",
  bad_request: "Invalid request. Check the parameters.",
  method_not_allowed: "Method not allowed.",
  internal: "Internal server error.",
};

/** The English text for an error code, or the original message for a code without one. */
export const englishError = (code: string, message: string) =>
  // A validation error keeps its detail (which field, and why); only the prefix is Spanish.
  code === "validation" ? message.replace(/^Datos inválidos: /, "Invalid input: ") : (ENGLISH_ERRORS[code] ?? message);

/** onSend hook: rewrites `{error: {code, message}}` bodies to English. */
export async function englishErrors(_req: FastifyRequest, reply: FastifyReply, payload: unknown) {
  if (reply.statusCode < 400 || typeof payload !== "string") return payload;
  try {
    const body = JSON.parse(payload) as { error?: { code?: string; message?: string } };
    if (!body.error?.code) return payload;
    body.error.message = englishError(body.error.code, body.error.message ?? "");
    return JSON.stringify(body);
  } catch {
    return payload;
  }
}
