import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import type { ActionResult } from "@/server/result";

const DEFAULT_MAX_BYTES = 100_000;
const ORIGIN = new URL(env.AUTH_URL).origin;

function fail(
  status: number,
  code: string,
  fields?: Record<string, string[] | undefined>,
): Response {
  return Response.json({ error: { status, code, fields } }, { status });
}

type Handler<Schema extends z.ZodObject, User> = (
  user: User,
  body: z.output<Schema>,
  request: Request,
) => Promise<ActionResult>;

function jsonRoute<Schema extends z.ZodObject, User>(
  schema: Schema,
  getUser: () => Promise<User | Response>,
  handler: Handler<Schema, User>,
  maxBytes: number,
) {
  return async (request: Request): Promise<Response> => {
    try {
      // SameSite çerezin üstüne ikinci CSRF önlemi.
      if (request.headers.get("origin") !== ORIGIN) {
        return fail(403, "INVALID_ORIGIN");
      }
      const user = await getUser();
      if (user instanceof Response) return user;

      const length = Number(request.headers.get("content-length") ?? NaN);
      if (!(length <= maxBytes)) return fail(413, "BODY_TOO_LARGE");
      const json: unknown = await request.json().catch(() => null);
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        const { fieldErrors } = z.flattenError(parsed.error);
        return fail(400, "INVALID_INPUT", fieldErrors);
      }

      const result = await handler(user, parsed.data, request);
      const { error } = result;
      return error
        ? fail(error.status, error.code ?? "FAILED")
        : Response.json(result);
    } catch (error) {
      log.error("api.failed", { path: new URL(request.url).pathname, error });
      return fail(500, "INTERNAL");
    }
  };
}

/**
 * Giriş isteyen, JSON alan API uçlarının ortak kalıbı. Sırasıyla kaynak site,
 * oturum, boyut ve Zod denetimi yapar; iş `src/server` içindeki işlevdedir.
 *
 *   export const POST = userRoute(schema, (user, body) => islem(user.id, body));
 */
export function userRoute<Schema extends z.ZodObject>(
  schema: Schema,
  handler: Handler<Schema, CurrentUser>,
  { maxBytes = DEFAULT_MAX_BYTES } = {},
) {
  const getUser = async () =>
    (await getCurrentUser()) ?? fail(401, "UNAUTHORIZED");
  return jsonRoute(schema, getUser, handler, maxBytes);
}

/** Aynı kalıp, misafire de açık: `user` null olabilir. */
export function publicRoute<Schema extends z.ZodObject>(
  schema: Schema,
  handler: Handler<Schema, CurrentUser | null>,
  { maxBytes = DEFAULT_MAX_BYTES } = {},
) {
  return jsonRoute(schema, getCurrentUser, handler, maxBytes);
}
