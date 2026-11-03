import { badRequest } from "@/lib/api-route";

/**
 * Session ownership, which is two-branched, plus one standing exception.
 *
 * A freestyle session is owned directly (`Session.userId`); a program session is
 * owned through its program (`Session.programId -> Program.userId`). PostgREST
 * can't express "either of these" as one filter, so it has to be checked after
 * the fetch — which is exactly why it kept being written out by hand in each
 * route, and why one route (POST /api/workouts) was missing it altogether.
 *
 * The exception: a session whose program has `isShared = true` (there is
 * exactly one — Malvern FC, see src/lib/malvern-fc.ts) is readable and
 * loggable by EVERY signed-in athlete, not just its nominal owner. That flag
 * is the one and only way in; nothing else widens this check.
 *
 * The service-role client bypasses RLS, so this is the only thing standing
 * between a session id and another athlete's training data.
 */

type Db = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => { maybeSingle: () => Promise<{ data: unknown }> };
    };
  };
};

export type OwnershipResult = { ok: true } | { ok: false; response: Response };

/**
 * Confirm the signed-in athlete may use this session — owns it, or it's the
 * one shared exception above.
 *
 * Answers 404 rather than 403 on refusal, and the same 404 for a session that
 * doesn't exist — a wrong-owner request shouldn't be able to confirm the id is
 * real.
 */
export async function assertSessionOwner(
  db: unknown,
  sessionId: string,
  userId: string,
): Promise<OwnershipResult> {
  const { data } = await (db as Db)
    .from("Session")
    .select("id, userId, program:Program(userId, isShared)")
    .eq("id", sessionId)
    .maybeSingle();

  const row = data as
    | { userId: string | null; program: { userId: string; isShared: boolean } | null }
    | null;
  const ownerId = row?.userId ?? row?.program?.userId ?? null;
  const allowed = row && (ownerId === userId || row.program?.isShared === true);

  if (!allowed) {
    return { ok: false, response: badRequest("Session not found", 404) };
  }
  return { ok: true };
}
