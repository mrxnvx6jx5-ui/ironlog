import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";
import { completionKeys, isCompleted, safeTimeZone } from "@/lib/schedule/completion";
import {
  dateKey, parseDateKey, resumeMondayAfterBreak, shiftPastBreak,
  type BreakAffectedRow,
} from "@/lib/programs/schedule";

const bodySchema = z
  .object({
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    /** Free text — "injury", "holiday", or whatever the athlete types. */
    reason: z.string().max(60).optional().nullable(),
    /** The athlete's IANA zone, for matching ScheduledSession rows against
     *  logged workouts — see lib/schedule/completion. Falls back to UTC. */
    tz: z.string().max(64).optional().nullable(),
  })
  .refine((b) => b.startDate <= b.endDate, {
    message: "The break must end on or after the day it starts.",
    path: ["endDate"],
  });

/**
 * Add a break (injury, holiday, anything else) to an active program.
 *
 * Pushes every not-yet-trained `ScheduledSession` dated on or after
 * `startDate` out past the break, resuming on the Monday of the week
 * FOLLOWING `endDate` — see shiftPastBreak in lib/programs/schedule.ts for
 * how that preserves which weekday each session falls on and the spacing
 * between sessions, just slid later. Rows before the break, and rows that
 * already have a logged workout, are left exactly where they are.
 */
export const POST = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const body = await parseBody(request, bodySchema, "Invalid break");
  if (!body.ok) return body.response;
  const { startDate, endDate, reason, tz } = body.data;

  const { data: program } = await db
    .from("Program")
    .select("id, isActive, isArchived, completedAt")
    .eq("id", params.id)
    .eq("userId", userId)
    .maybeSingle();

  if (!program) return badRequest("Not found", 404);
  if (!program.isActive || program.isArchived || program.completedAt) {
    return badRequest("Only an active program can take a break.");
  }

  const { data: sessions, error: sessionsError } = await db
    .from("Session")
    .select("id, order")
    .eq("programId", params.id);
  if (sessionsError) return serverError(sessionsError.message);

  const sessionRows = (sessions ?? []) as Array<{ id: string; order: number | null }>;
  const sessionIds = sessionRows.map((s) => s.id);
  const orderBySessionId = new Map(sessionRows.map((s) => [s.id, s.order ?? 0]));
  const sessionsPerWeek = sessionRows.length;

  // Nothing to move — still a valid break (e.g. an empty or not-yet-scheduled
  // program), just one that doesn't touch the calendar.
  let movedCount = 0;
  if (sessionIds.length > 0) {
    const [{ data: scheduled, error: scheduledError }, { data: logs, error: logsError }] = await Promise.all([
      db
        .from("ScheduledSession")
        .select("id, sessionId, date")
        .eq("userId", userId)
        .in("sessionId", sessionIds)
        .gte("date", startDate)
        .order("date", { ascending: true }),
      // Only this program's sessions, so the completion check can't be
      // fooled by a same-day workout logged against an unrelated session.
      db.from("WorkoutLog").select("id, sessionId, date").eq("userId", userId).in("sessionId", sessionIds),
    ]);
    if (scheduledError) return serverError(scheduledError.message);
    if (logsError) return serverError(logsError.message);

    const doneKeys = completionKeys(
      (logs ?? []) as Array<{ sessionId: string; date: string }>,
      safeTimeZone(tz),
    );

    const affected: BreakAffectedRow[] = ((scheduled ?? []) as Array<{ id: string; sessionId: string; date: string }>)
      // A row already trained (within the break window or otherwise) stays
      // exactly where it is — moving a session the athlete already did would
      // misrepresent what actually happened.
      .filter((row) => !isCompleted(doneKeys, row.sessionId, row.date))
      .map((row) => ({
        id: row.id,
        date: String(row.date).slice(0, 10),
        sessionOrder: orderBySessionId.get(row.sessionId) ?? 0,
      }));

    if (affected.length > 0) {
      const moved = shiftPastBreak(affected, parseDateKey(endDate), sessionsPerWeek);
      // Supabase has no bulk "update row N to value N" in one call — these are
      // independent UPDATEs, run in parallel since none of them conflict.
      const results = await Promise.all(
        moved.map((m) => db.from("ScheduledSession").update({ date: m.date }).eq("id", m.id)),
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) return serverError(failed.error.message);
      movedCount = moved.length;
    }
  }

  const { data: created, error: insertError } = await db
    .from("ProgramBreak")
    .insert({ programId: params.id, startDate, endDate, reason: reason?.trim() || null })
    .select()
    .single();
  if (insertError) return serverError(insertError.message);

  return NextResponse.json(
    {
      break: created,
      sessionsMoved: movedCount,
      resumesOn: dateKey(resumeMondayAfterBreak(parseDateKey(endDate))),
    },
    { status: 201 },
  );
});

/** This program's breaks, newest first — past and current. */
export const GET = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const { data: program } = await db
    .from("Program")
    .select("id")
    .eq("id", params.id)
    .eq("userId", userId)
    .maybeSingle();
  if (!program) return badRequest("Not found", 404);

  const { data, error } = await db
    .from("ProgramBreak")
    .select("*")
    .eq("programId", params.id)
    .order("startDate", { ascending: false });
  if (error) return serverError(error.message);

  return NextResponse.json(data ?? []);
});
