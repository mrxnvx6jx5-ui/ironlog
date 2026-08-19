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
});

/**
 * Bounded on every axis. This is athlete-supplied JSON going into a JSONB
 * column that is rewritten on a timer-ish cadence, so an unbounded body would
 * be a cheap way to fill the table.
 */
const snapshotSchema = z.object({
  version: z.literal(PROGRESS_VERSION),
  sets: z.record(z.string().uuid(), z.array(setEntry).max(60)),
  roundsBySection: z.record(z.string().max(64), z.number().int().min(0).max(999)),
  roundEx: z.record(z.string().uuid(), z.object({ reps: z.string().max(10), load: z.string().max(12) })),
  sectionDone: z.record(z.string().max(64), z.boolean()),
  addedIds: z.array(z.string().uuid()).max(50),
  supersetGroups: z.record(z.string().max(64), z.array(z.string().uuid()).max(12)),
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
