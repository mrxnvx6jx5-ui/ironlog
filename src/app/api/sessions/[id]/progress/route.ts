import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, parseBody, serverError, type RouteContext } from "@/lib/api-route";
import { assertSessionOwner } from "@/lib/api-session";
import { PROGRESS_VERSION } from "@/lib/workout/progress";

/**
 * The in-flight workout draft.
 *
 * The logger checkpoints here every time an exercise or a section is completed,
 * so a closed tab or a flat battery costs at most the exercise in progress
 * rather than the whole session. The draft is deleted as soon as the real
 * WorkoutLog is written by POST /api/sessions/log — it is a resume buffer, and
 * nothing that measures training ever reads it (see prisma/schema.prisma).
 */

const setEntry = z.object({
  reps: z.string().max(10),
  load: z.string().max(12),
  done: z.boolean(),
  warmup: z.boolean(),
  /** Seconds held on a timed set. Optional: rep-based sets never send it, and
   *  a draft saved before timed exercises existed won't have it either. */
  seconds: z.string().max(6).optional(),
});

/**
 * An exercise the logger holds sets against: a real Exercise row, or a
 * travel-mode stand-in, which exists only in the client until the workout is
 * submitted and so is identified as `swap:<the id it replaces>`. Validating
 * these as bare uuids rejected every checkpoint the moment travel mode was
 * used — a 422 the athlete would only see as "NOT SAVED".
 */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const exerciseKey = z.string().regex(new RegExp(`^(swap:)?${UUID}$`, "i"), "not an exercise id");

/** A travel-mode stand-in, as lib/workout/substitutions builds it. */
const standIn = z.object({
  id: exerciseKey,
  name: z.string().max(120),
  libraryExerciseId: z.string().uuid().nullable().optional(),
  role: z.string().max(20).nullable(),
  sectionId: z.string().max(64).nullable(),
  order: z.number().int().min(0).max(999).optional(),
  sets: z.number().int().min(0).max(30),
  warmupSets: z.number().int().min(0).max(10).nullable(),
  reps: z.string().max(20),
  loadTarget: z.number().nullable(),
  restSeconds: z.number().int().min(0).max(3600).nullable(),
  supersetGroup: z.string().max(64).nullable(),
  library: z
    .object({
      instructions: z.string().max(4000).nullable(),
      videoUrl: z.string().max(500).nullable(),
      category: z.string().max(40).nullable(),
      equipment: z.string().max(40).nullable(),
      muscleGroup: z.string().max(40).nullable(),
    })
    .nullable(),
});

/**
 * Bounded on every axis. This is athlete-supplied JSON going into a JSONB
 * column that is rewritten on a timer-ish cadence, so an unbounded body would
 * be a cheap way to fill the table.
 */
const snapshotSchema = z.object({
  version: z.literal(PROGRESS_VERSION),
  sets: z.record(exerciseKey, z.array(setEntry).max(60)),
  roundsBySection: z.record(z.string().max(64), z.number().int().min(0).max(999)),
  roundEx: z.record(exerciseKey, z.object({ reps: z.string().max(10), load: z.string().max(12) })),
  sectionDone: z.record(z.string().max(64), z.boolean()),
  addedIds: z.array(z.string().uuid()).max(50),
  supersetGroups: z.record(z.string().max(64), z.array(exerciseKey).max(12)),
  // Keyed by the programmed exercise each stand-in replaces. Optional: drafts
  // written before travel mode shipped have none.
  swaps: z.record(z.string().uuid(), standIn).optional(),
});

const bodySchema = z.object({
  state: snapshotSchema,
  durationSeconds: z.number().int().min(0).max(86400).default(0),
});

/** The saved draft for this session, or `{ progress: null }` if there isn't one. */
export const GET = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const owns = await assertSessionOwner(db, params.id, userId);
  if (!owns.ok) return owns.response;

  const { data, error } = await db
    .from("SessionProgress")
    .select("state, durationSeconds, updatedAt")
    .eq("sessionId", params.id)
    .eq("userId", userId)
    .maybeSingle();
  if (error) return serverError(error.message);

  // A draft written by an older logger is not offered back — the client would
  // have to guess at a shape it no longer understands.
  const state = data?.state as { version?: number } | undefined;
  if (!data || state?.version !== PROGRESS_VERSION) return NextResponse.json({ progress: null });

  return NextResponse.json({ progress: data });
});

/**
 * Write a checkpoint. Upserts on (userId, sessionId), so the draft is
 * overwritten in place however many exercises the athlete gets through.
 */
async function saveProgress({
  userId,
  db,
  request,
  params,
}: RouteContext<{ id: string }>): Promise<Response> {
  const body = await parseBody(request, bodySchema, "Invalid progress snapshot");
  if (!body.ok) return body.response;

  const owns = await assertSessionOwner(db, params.id, userId);
  if (!owns.ok) return owns.response;

  const savedAt = new Date().toISOString();
  const { error } = await db.from("SessionProgress").upsert(
    {
      userId,
      sessionId: params.id,
      state: body.data.state,
      durationSeconds: body.data.durationSeconds,
      updatedAt: savedAt,
    },
    { onConflict: "userId,sessionId" },
  );
  if (error) return serverError(error.message);

  return NextResponse.json({ savedAt });
}

export const PUT = authedRoute<{ id: string }>(saveProgress);

/**
 * Same as PUT. `navigator.sendBeacon` — the only save that survives the tab
 * being closed — can only issue a POST, and that flush is the whole point of
 * this route, so POST is a first-class way in rather than an alias nobody uses.
 */
export const POST = authedRoute<{ id: string }>(saveProgress);

/** Discard the draft: the session was completed, or abandoned deliberately. */
export const DELETE = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const owns = await assertSessionOwner(db, params.id, userId);
  if (!owns.ok) return owns.response;

  const { error } = await db
    .from("SessionProgress")
    .delete()
    .eq("sessionId", params.id)
    .eq("userId", userId);
  if (error) return serverError(error.message);

  return NextResponse.json({ deleted: true });
});
