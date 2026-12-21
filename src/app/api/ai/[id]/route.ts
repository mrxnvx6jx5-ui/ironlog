import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";
import { blockSchedule, nextMonday } from "@/lib/programs/schedule";
import { parseStoredWeekFocus } from "@/lib/programs/week-focus";

/** Re-validate the draft's declared week focus before it reaches the column. */
function normaliseWeekFocus(raw: unknown): Array<{ week: number; focus: string; detail: string }> | null {
  const weeks = parseStoredWeekFocus(raw);
  if (weeks.length === 0) return null; // fall back to parsing the progression text
  return weeks.map((w) => ({ week: w.week, focus: w.label, detail: w.detail }));
}

const decisionSchema = z.object({
  action: z.enum(["accept", "reject"]),
  /** The client's LOCAL today, so week one starts in their timezone, not UTC. */
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const POST = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const body = await parseBody(request, decisionSchema, "Invalid action");
  if (!body.ok) return body.response;

  const { data: gen } = await db
    .from("GenerationLog")
    .select("*")
    .eq("id", params.id)
    .eq("userId", userId)
    .single();

  if (!gen) return badRequest("Not found", 404);

  if (body.data.action === "reject") {
    await db.from("GenerationLog").update({ status: "rejected" }).eq("id", params.id);
    return NextResponse.json({ status: "rejected" });
  }

  // Accept — create the program from the stored (enriched) draft.
  const parsed = JSON.parse(gen.rawResponse);

  // Layer 3: every exercise must resolve to an ACTIVE library entry. The name
  // is copied from the library (authoritative) — we never insert a raw name.
  const allExercises: { libraryExerciseId?: string }[] = parsed.sessions.flatMap(
    (s: { sections: { exercises: unknown[] }[] }) => s.sections.flatMap((sec) => sec.exercises),
  );
  const neededIds = Array.from(
    new Set(allExercises.map((e) => e.libraryExerciseId).filter((x): x is string => Boolean(x))),
  );
  const { data: libRows } = await db
    .from("LibraryExercise")
    .select("id, name")
    .in("id", neededIds.length ? neededIds : ["__none__"])
    .eq("isActive", true)
    .eq("isArchived", false);
  const libName = new Map((libRows ?? []).map((r) => [r.id as string, r.name as string]));
  if (allExercises.some((e) => !e.libraryExerciseId || !libName.has(e.libraryExerciseId))) {
    return badRequest(
      "This draft references an exercise that is no longer in the active library. Nothing was created.",
      409,
    );
  }

  const { data: program, error: programError } = await db
    .from("Program")
    .insert({
      userId,
      name: parsed.name,
      description: parsed.progression
        ? `${parsed.description}\n\nProgression:\n${parsed.progression}`
        : parsed.description,
      // Validated on the way in rather than trusted: the draft JSON is the
      // model's output, and this column is read straight back onto the calendar.
      weekFocus: normaliseWeekFocus(parsed.weekFocus),
      isActive: true,
    })
    .select()
    .single();

  if (programError) return serverError(programError.message);

  // Build the whole session/section/exercise tree in memory with
  // client-generated ids, then bulk-insert each level in a single round-trip
  // (FK order: sessions → sections → exercises). This replaces ~one insert per
  // row (which could be 100+ sequential round-trips for a full block).
  const sessionIds: string[] = [];
  const sessionRows: Record<string, unknown>[] = [];
  const sectionRows: Record<string, unknown>[] = [];
  const exerciseRows: Record<string, unknown>[] = [];

  parsed.sessions.forEach(
    (session: { name: string; sections?: Array<Record<string, unknown> & { exercises: Array<Record<string, unknown>> }> }, sessionIdx: number) => {
      const sessionId = randomUUID();
      sessionIds[sessionIdx] = sessionId;
      sessionRows.push({ id: sessionId, programId: program.id, name: session.name, order: sessionIdx });
      let exOrder = 0;
      (session.sections ?? []).forEach((sec, secIdx) => {
        const sectionId = randomUUID();
        sectionRows.push({
          id: sectionId,
          sessionId,
          name: sec.name,
          type: sec.type || "reps",
          timeCapSeconds: sec.timeCapSeconds || null,
          workSeconds: sec.workSeconds || null,
          restSeconds: sec.restBetweenRoundsSeconds || null,
          rounds: sec.rounds || null,
          order: secIdx,
        });
        for (const exercise of sec.exercises) {
          exerciseRows.push({
            sessionId,
            sectionId,
            libraryExerciseId: exercise.libraryExerciseId,
            name: libName.get(exercise.libraryExerciseId as string) as string,
            sets: exercise.sets,
            warmupSets: exercise.warmupSets || 0,
            reps: exercise.reps,
            // The draft (built by normaliseTimedPrescription in /api/ai) has
            // already worked these out — durationSeconds for a held movement,
            // distanceMeters for one measured by ground covered, perSide for
            // one prescribed on each side. Dropped here until now: every
            // AI-accepted program lost its time controls at exactly this
            // step, regardless of what the draft correctly said.
            durationSeconds: exercise.durationSeconds ?? null,
            distanceMeters: exercise.distanceMeters ?? null,
            perSide: exercise.perSide === true,
            loadTarget: exercise.loadTarget || null,
            restSeconds: exercise.restSeconds || null,
            notes: exercise.notes || null,
            order: exOrder++,
          });
        }
      });
    },
  );

  const { error: sessErr } = await db.from("Session").insert(sessionRows);
  if (sessErr) return serverError(sessErr.message);
  if (sectionRows.length > 0) {
    const { error: secErr } = await db.from("WorkoutSection").insert(sectionRows);
    if (secErr) return serverError(secErr.message);
  }
  if (exerciseRows.length > 0) {
    const { error: exErr } = await db.from("Exercise").insert(exerciseRows);
    if (exErr) return serverError(exErr.message);
  }

  // Auto-schedule the block onto the calendar with rest days, repeating each
  // week for the block duration.
  const blockWeeks = Math.min(Math.max(Number(parsed.blockWeeks) || 4, 1), 16);
  const startFrom = body.data.startDate
    ? (() => {
        const [y, m, d] = body.data.startDate!.split("-").map(Number);
        return new Date(y, m - 1, d);
      })()
    : new Date();
  const rows = blockSchedule(nextMonday(startFrom), blockWeeks, sessionIds.length)
    .filter((slot) => sessionIds[slot.sessionIndex])
    .map((slot) => ({ userId, sessionId: sessionIds[slot.sessionIndex], date: slot.date }));
  if (rows.length > 0) {
    await db.from("ScheduledSession").insert(rows);
  }

  await db
    .from("GenerationLog")
    .update({ status: "accepted", programId: program.id })
    .eq("id", params.id);

  return NextResponse.json({ status: "accepted", programId: program.id });
});
