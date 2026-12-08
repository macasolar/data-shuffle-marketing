import { StepError, TransientError } from "./types.js";

const NETWORK_CODES = new Set(["ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"]);

/** Only temporary failures retry: timeout, rate limit, 5xx, dropped connection. */
export function isTransient(err: unknown, depth = 0): boolean {
  if (depth > 5 || !err || typeof err !== "object") return false;
  if (err instanceof TransientError) return true;
  if (err instanceof StepError) return false;
  const e = err as { name?: string; code?: string; status?: number; statusCode?: number; isRetryable?: boolean; cause?: unknown };
  if (e.isRetryable === true) return true;
  const status = e.statusCode ?? e.status;
  if (typeof status === "number" && (status === 408 || status === 429 || status >= 500)) return true;
  if (e.name === "TimeoutError" || e.name === "AbortError") return true;
  if (e.code && NETWORK_CODES.has(e.code)) return true;
  return isTransient(e.cause, depth + 1);
}

/** Seconds before retry number `attempt` (1-based): 30, 60, 120... */
export const backoffSeconds = (attempt: number) => 30 * 2 ** Math.max(0, attempt - 1);
