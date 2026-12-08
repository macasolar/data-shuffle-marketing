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
export const badRequest = (message: string, code = "bad_request") => new AppError(400, code, message);

/** Maps a Postgres unique violation to a 409. */
export function conflictOnUnique(err: unknown, message: string): never {
  if (typeof err === "object" && err && "code" in err && err.code === "23505") throw new AppError(409, "conflict", message);
  if (typeof err === "object" && err && "cause" in err) conflictOnUnique(err.cause, message);
  throw err;
}
