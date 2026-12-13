// Every API error leaves as {error: {code, message}}; the message is Spanish (the portal shows it).
export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = "Recurso") => new AppError(404, "not_found", `${what} no encontrado`);
export const forbidden = () => new AppError(403, "forbidden", "No autorizado para esta acción");
/** 403: restoring a version is for the owners of the company. */
export const ownerRequired = () => new AppError(403, "owner_required", "Solo los dueños pueden restaurar una versión.");
export const badRequest = (message: string, code = "bad_request") => new AppError(400, code, message);

/** Maps a Postgres unique violation to a 409. */
export function conflictOnUnique(err: unknown, message: string): never {
  if (typeof err === "object" && err && "code" in err && err.code === "23505") throw new AppError(409, "conflict", message);
  if (typeof err === "object" && err && "cause" in err) conflictOnUnique(err.cause, message);
  throw err;
}

/** 402: the user's plan does not allow it; the message names the limit (Spanish, shown by the portal). */
export const planLimit = (message: string) => new AppError(402, "plan_limit", message);
