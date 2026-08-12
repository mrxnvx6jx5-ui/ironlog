import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";
import { completionKeys, isCompleted, safeTimeZone } from "@/lib/schedule/completion";

type RawScheduled = {
  id: string;
  date: string;
  sessionId: string;
  session: {
    name: string;
    program: { name: string; isArchived: boolean; completedAt: string | null } | null;
  } | null;
};

export const GET = authedRoute(async ({ userId, db, request }) => {
  // The athlete's IANA zone, sent by the client. Completion compares a UTC
  // timestamp against a local calendar day, so without it a morning session
  // in UTC+10 lands on the previous UTC day and never marks its scheduled slot.
  const tz = safeTimeZone(new URL(request.url).searchParams.get("tz"));

  const { data, error } = await db
    .from("ScheduledSession")
    .select(`id, date, sessionId, session:Session(name, program:Program(name, isArchived, completedAt))`)
    .eq("userId", userId)
    .order("date", { ascending: true });

  if (error) return serverError(error.message);

  // A scheduled session counts as "completed" when a WorkoutLog exists for the
  // same session on the same calendar day. Keyed by sessionId|YYYY-MM-DD so a
  // weekly-repeating session only marks the day it was actually done.
  const { data: logs } = await db
    .from("WorkoutLog")
    .select("sessionId, date")
    .eq("userId", userId);
  const doneKeys = completionKeys(logs as Array<{ sessionId: string; date: string }> | null, tz);

  // Only show sessions from live programs — archived/completed programs drop
  // off the calendar.
  const scheduled = ((data ?? []) as unknown as RawScheduled[])
    .filter((r) => r.session?.program && !r.session.program.isArchived && !r.session.program.completedAt)
    .map((r) => ({
      id: r.id,
      date: r.date, // YYYY-MM-DD
      sessionId: r.sessionId,
      sessionName: r.session?.name ?? "Session",
      programName: r.session?.program?.name ?? null,
      completed: isCompleted(doneKeys, r.sessionId, r.date),
    }));

  return NextResponse.json({ scheduled });
});

const createSchema = z.object({
  sessionId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
});

export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, createSchema, "Invalid request");
  if (!body.ok) return body.response;
  const { sessionId, date } = body.data;

  // Ownership: the session's program must belong to this user.
  const { data: owned } = await db
    .from("Session")
    .select("id, program:Program!inner(userId)")
    .eq("id", sessionId)
    .eq("program.userId", userId)
    .maybeSingle();
  if (!owned) return badRequest("Session not found", 404);

  const { data: created, error } = await db
    .from("ScheduledSession")
    .insert({ userId, sessionId, date })
    .select("id, date, sessionId")
    .single();
  if (error) return serverError(error.message);

  return NextResponse.json(created, { status: 201 });
});

const patchSchema = z.object({
  id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
});

/** Move a scheduled session to another day (calendar reorder). */
export const PATCH = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, patchSchema, "Invalid request");
  if (!body.ok) return body.response;

  const { data, error } = await db
    .from("ScheduledSession")
    .update({ date: body.data.date })
    .eq("id", body.data.id)
    .eq("userId", userId)
    .select("id, date, sessionId")
    .maybeSingle();
  if (error) return serverError(error.message);
  if (!data) return badRequest("Not found", 404);

  return NextResponse.json(data);
});

const deleteSchema = z.object({ id: z.string().uuid() });

export const DELETE = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, deleteSchema, "Invalid request");
  if (!body.ok) return body.response;

  const { error } = await db
    .from("ScheduledSession")
    .delete()
    .eq("id", body.data.id)
    .eq("userId", userId);
  if (error) return serverError(error.message);

  return NextResponse.json({ deleted: true });
});
