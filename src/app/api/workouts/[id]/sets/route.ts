import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError, type RouteContext } from "@/lib/api-route";

const LOAD_MIN = 0;
const LOAD_MAX = 1000;

const correctSchema = z.object({
  action: z.literal("correct"),
  setIds: z.array(z.string().uuid()).min(1),
  expectedLoad: z.number(),
  newLoad: z.number().min(LOAD_MIN).max(LOAD_MAX),
});
const confirmSchema = z.object({
  action: z.literal("confirm"),
  setIds: z.array(z.string().uuid()).min(1),
  expectedLoad: z.number(),
});
const restoreSchema = z.object({
  action: z.literal("restore"),
  setId: z.string().uuid(),
  expectedLoad: z.number(),
});
const patchSchema = z.discriminatedUnion("action", [correctSchema, confirmSchema, restoreSchema]);

const STALE_MESSAGE = "This set has changed since you opened it. Reload and try again.";
const SET_FIELDS = "id, setNumber, reps, load, originalLoad, loadCorrectedAt, loadConfirmedAt";

type Db = RouteContext<unknown>["db"];
type Target = { id: string; load: number; originalLoad: number | null };

/** The targeted rows, scoped to this workout — never any other workout's
 *  SetLog, whether it's someone else's or the same user's. */
async function fetchTargets(db: Db, workoutId: string, ids: string[]): Promise<Target[] | null> {
  const { data, error } = await db
    .from("SetLog")
    .select("id, load, originalLoad")
    .eq("workoutLogId", workoutId)
    .in("id", ids);
  if (error) return null;
  return (data ?? []) as unknown as Target[];
}

export const PATCH = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const workoutId = decodeURIComponent(params.id ?? "").trim();
  if (!workoutId) return badRequest("A workout id is required");

  const body = await parseBody(request, patchSchema, "Invalid action");
  if (!body.ok) return body.response;

  // Ownership checked once, here, before any SetLog is touched. Every query
  // below is additionally scoped to this workout id — bypassing RLS with the
  // service-role client means this scoping is the only thing standing
  // between "my workout" and "anyone's workout".
  const { data: workout } = await db.from("WorkoutLog").select("id").eq("id", workoutId).eq("userId", userId).single();
  if (!workout) return badRequest("Not found", 404);

  if (body.data.action === "restore") {
    const { setId, expectedLoad } = body.data;
    const targets = await fetchTargets(db, workoutId, [setId]);
    if (targets === null) return serverError("Failed to read set");
    const target = targets[0];
    if (!target || target.load !== expectedLoad || target.originalLoad === null) {
      return badRequest(STALE_MESSAGE, 409);
    }

    const { data, error } = await db
      .from("SetLog")
      .update({ load: target.originalLoad, originalLoad: null, loadCorrectedAt: null })
      .eq("id", setId)
      .eq("workoutLogId", workoutId)
      .eq("load", expectedLoad)
      .select(SET_FIELDS);
    if (error) return serverError(error.message);
    if (!data || data.length !== 1) return badRequest(STALE_MESSAGE, 409);
    return NextResponse.json({ sets: data });
  }

  const { setIds, expectedLoad } = body.data;
  const targets = await fetchTargets(db, workoutId, setIds);
  if (targets === null) return serverError("Failed to read sets");

  // Covers a missing id, a duplicate id (de-duped by `.in()`, so the count
  // falls short), and an id that belongs to a different workout — all of
  // them fail closed as "nothing matches what was expected".
  if (targets.length !== setIds.length || targets.some((t) => t.load !== expectedLoad)) {
    return badRequest(STALE_MESSAGE, 409);
  }

  if (body.data.action === "confirm") {
    const { data, error } = await db
      .from("SetLog")
      .update({ loadConfirmedAt: new Date().toISOString() })
      .eq("workoutLogId", workoutId)
      .in("id", setIds)
      .eq("load", expectedLoad)
      .select(SET_FIELDS);
    if (error) return serverError(error.message);
    if (!data || data.length !== setIds.length) return badRequest(STALE_MESSAGE, 409);
    return NextResponse.json({ sets: data });
  }

  // action === "correct"
  const { newLoad } = body.data;
  const now = new Date().toISOString();

  // Several sets together are only ever allowed when every one of them is
  // still untouched — otherwise a single update can't set the right
  // `originalLoad` for each (some would need their existing original kept,
  // others would need it set for the first time).
  if (setIds.length > 1) {
    if (targets.some((t) => t.originalLoad !== null)) return badRequest(STALE_MESSAGE, 409);

    const { data, error } = await db
      .from("SetLog")
      .update({ load: newLoad, originalLoad: expectedLoad, loadCorrectedAt: now })
      .eq("workoutLogId", workoutId)
      .in("id", setIds)
      .eq("load", expectedLoad)
      .is("originalLoad", null)
      .select(SET_FIELDS);
    if (error) return serverError(error.message);
    if (!data || data.length !== setIds.length) return badRequest(STALE_MESSAGE, 409);
    return NextResponse.json({ sets: data });
  }

  // A single set, which may be correcting for the first time or the second —
  // `originalLoad` is set only if it wasn't already, so the very first value
  // survives no matter how many times `load` changes afterwards.
  const target = targets[0];
  const updates: Record<string, unknown> = { load: newLoad, loadCorrectedAt: now };
  if (target.originalLoad === null) updates.originalLoad = expectedLoad;

  const { data, error } = await db
    .from("SetLog")
    .update(updates)
    .eq("id", setIds[0])
    .eq("workoutLogId", workoutId)
    .eq("load", expectedLoad)
    .select(SET_FIELDS);
  if (error) return serverError(error.message);
  if (!data || data.length !== 1) return badRequest(STALE_MESSAGE, 409);
  return NextResponse.json({ sets: data });
});
