import { NextResponse } from "next/server";
import type { z } from "zod";
import { authed } from "@/lib/api-auth";

/**
 * Wrapper for authenticated API routes.
 *
 * Every route was opening with the same twelve lines: call `authed()`, bail on
 * its error response, wrap the body in try/catch, and turn anything thrown into
 * a 500. Repeated 23 times, that drifted — some routes logged the failure,
 * some swallowed it, and the JSON error shape varied.
 *
 *   export const POST = authedRoute(async ({ userId, db, request }) => {
 *     const body = await parseBody(request, schema);
 *     if (!body.ok) return body.response;
 *     ...
 *     return NextResponse.json(result);
 *   });
 *
 * The service-role client bypasses RLS, so handlers must still scope every
 * query by `userId` — this only removes the plumbing, not that obligation.
 */

type Authed = Extract<Awaited<ReturnType<typeof authed>>, { error: null }>;

export type RouteContext<P> = {
  userId: Authed["userId"];
  db: Authed["db"];
  request: Request;
  /** Dynamic segment values, already awaited. `{}` for static routes. */
  params: P;
};

/** Next passes params as a promise on dynamic routes and omits it otherwise. */
type NextContext<P> = { params?: Promise<P> } | undefined;

export function authedRoute<P = Record<string, string>>(
  handler: (ctx: RouteContext<P>) => Promise<Response>,
) {
  return async function (request: Request, context: NextContext<P>): Promise<Response> {
    try {
      const { error, userId, db } = await authed();
      if (error) return error;

      const params = context?.params ? await context.params : ({} as P);
      return await handler({ userId, db, request, params });
    } catch (e) {
      // Logged rather than swallowed: without this an unhandled failure is an
      // opaque 500 with nothing in the Vercel logs to explain it.
      console.error("[api] unhandled route error", e);
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  };
}

/** A parsed body, or the 422 to return. */
export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; response: Response };

/**
 * Validate a JSON body against a Zod schema. A malformed or absent body is
 * treated as invalid input rather than a crash, so a bad client gets 422
 * instead of 500.
 */
export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  message = "Invalid input",
): Promise<ParseResult<T>> {
  const raw = await request.json().catch(() => undefined);
  const result = schema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: message, details: result.error.flatten() },
        { status: 422 },
      ),
    };
  }
  return { ok: true, data: result.data };
}

/**
 * A database failure the handler chose to surface rather than throw.
 *
 * The real message is logged, never sent to the client. A Postgres/PostgREST
 * error routinely names the table, column or constraint involved (e.g.
 * `duplicate key value violates unique constraint "LibraryExercise_name_key"`)
 * — schema detail an attacker probing this API has no business learning from
 * a 500, and every one of the ~70 call sites across the routes was handing it
 * over verbatim. Logged with the same "[api]" prefix authedRoute's own catch
 * uses, so both paths show up together in the server logs.
 */
export function serverError(message: string): Response {
  console.error("[api] database error", message);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

/** A rejected request — bad state, missing resource, failed precondition. */
export function badRequest(message: string, status = 422): Response {
  return NextResponse.json({ error: message }, { status });
}
