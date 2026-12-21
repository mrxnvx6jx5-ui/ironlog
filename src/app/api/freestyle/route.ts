import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";
import { normaliseTimedPrescription } from "@/lib/workout/duration";

const exSchema = z.object({
  libraryExerciseId: z.string().uuid(),
  sets: z.number().int().min(1).max(30).default(3),
  reps: z.string().min(1).max(20),
  /** Seconds per set for a held movement. Omit for anything counted in reps. */
  durationSeconds: z.number().int().min(1).max(3600).optional().nullable(),
  /** Metres per set for a distance-based movement. Omit for anything else. */
  distanceMeters: z.number().positive().max(100_000).optional().nullable(),
  loadTarget: z.number().optional().nullable(),
  restSeconds: z.number().int().min(0).max(3600).optional().nullable(),
});

const sectionSchema = z.object({
  name: z.string().min(1).max(60),
  type: z.enum(["reps", "superset", "amrap", "interval"]),
  timeCapSeconds: z.number().int().min(0).max(7200).optional().nullable(),
  workSeconds: z.number().int().min(0).max(3600).optional().nullable(),
  restSeconds: z.number().int().min(0).max(3600).optional().nullable(),
  setsPerRound: z.number().int().min(0).max(100).optional().nullable(),
  roundRestSeconds: z.number().int().min(0).max(3600).optional().nullable(),
  rounds: z.number().int().min(0).max(100).optional().nullable(),
  exercises: z.array(exSchema).min(1),
});

const bodySchema = z.object({
  name: z.string().min(1).max(100),
  sections: z.array(sectionSchema).min(1),
});

/** Create a freestyle session with typed sections. Library-only. */
export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, bodySchema, "Invalid session");
  if (!body.ok) return body.response;

  // Resolve + validate every exercise against the active library (closed vocabulary).
  const ids = Array.from(
    new Set(body.data.sections.flatMap((s) => s.exercises.map((e) => e.libraryExerciseId))),
  );
  const { data: libRows } = await db
    .from("LibraryExercise")
    .select("id, name")
    .in("id", ids.length ? ids : ["__none__"])
    .eq("isActive", true)
    .eq("isArchived", false);
  const libName = new Map((libRows ?? []).map((r) => [r.id as string, r.name as string]));
  if (ids.some((id) => !libName.has(id))) {
    return badRequest("One or more exercises are not in the active library.");
  }

  // Same normalisation as every other way an exercise reaches the database
  // (see lib/workout/duration) — computed once, up front, so it can both feed
  // the AMRAP check below and the inserts further down without redoing it.
  const normalised = body.data.sections.map((sec) =>
    sec.exercises.map((e) => normaliseTimedPrescription(e, libName.get(e.libraryExerciseId) as string)),
  );

  // §12 (mandatory): an AMRAP section is a circuit of more than one exercise,
  // and every exercise in it is rep-based, not timed or distance-based.
  // Checked — and rejected — before anything is written, so a broken
  // freestyle AMRAP never reaches the database half-built.
  for (let i = 0; i < body.data.sections.length; i++) {
    const sec = body.data.sections[i];
    if (sec.type !== "amrap") continue;
    if (sec.exercises.length <= 1) {
      return badRequest(`"${sec.name}" has only ${sec.exercises.length} exercise — an AMRAP needs more than one.`);
    }
    const timedCount = normalised[i].filter((e) => e.durationSeconds !== null).length;
    if (timedCount > 0) {
      return badRequest(`"${sec.name}" has a timed exercise — AMRAP exercises must be rep-based.`);
    }
    const distanceCount = normalised[i].filter((e) => e.distanceMeters !== null).length;
    if (distanceCount > 0) {
      return badRequest(`"${sec.name}" has a distance-based exercise — AMRAP exercises must be rep-based.`);
    }
  }

  const { data: session, error: sErr } = await db
    .from("Session")
    .insert({ userId, isFreestyle: true, name: body.data.name.trim() })
    .select("id")
    .single();
  if (sErr || !session) return serverError(sErr?.message ?? "Could not create session");

  for (let i = 0; i < body.data.sections.length; i++) {
    const sec = body.data.sections[i];
    const { data: section, error: secErr } = await db
      .from("WorkoutSection")
      .insert({
        sessionId: session.id,
        name: sec.name.trim(),
        type: sec.type,
        timeCapSeconds: sec.timeCapSeconds ?? null,
        workSeconds: sec.workSeconds ?? null,
        restSeconds: sec.restSeconds ?? null,
        setsPerRound: sec.setsPerRound ?? null,
        roundRestSeconds: sec.roundRestSeconds ?? null,
        rounds: sec.rounds ?? null,
        order: i,
      })
      .select("id")
      .single();
    if (secErr || !section) return serverError(secErr?.message ?? "Could not create section");

    const rows = sec.exercises.map((e, j) => {
      const timed = normalised[i][j];
      return {
        sessionId: session.id,
        sectionId: section.id,
        libraryExerciseId: e.libraryExerciseId,
        name: libName.get(e.libraryExerciseId) as string,
        sets: e.sets,
        reps: timed.reps.trim(),
        durationSeconds: timed.durationSeconds,
        distanceMeters: timed.distanceMeters,
        perSide: timed.perSide,
        loadTarget: e.loadTarget ?? null,
        restSeconds: e.restSeconds ?? null,
        order: j,
      };
    });
    const { error: exErr } = await db.from("Exercise").insert(rows);
    if (exErr) return serverError(exErr.message);
  }

  return NextResponse.json({ sessionId: session.id }, { status: 201 });
});
