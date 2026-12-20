import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, parseBody, serverError } from "@/lib/api-route";

const createProgramSchema = z.object({
  name: z.string().min(1, "Program name is required").max(100),
  description: z.string().max(500).optional(),
  goal: z.string().max(200).optional(),
});

/**
 * The columns a program editor needs, named rather than `*`.
 *
 * `*` down three levels is the single most expensive read in the app: it
 * expands to every program, crossed with every session, crossed with every
 * exercise — the AI's full notes and prescription for each — when the caller
 * usually wants a name and a list of session names. Naming the columns also
 * stops a new column silently joining the payload.
 */
const FULL_SELECT =
  `id, name, description, goal, isActive, isArchived, completedAt, createdAt,
   sessions:Session(id, name, dayOfWeek, order, exercises:Exercise(id, name, sets, reps, durationSeconds, distanceMeters, loadTarget, restSeconds, order, ephemeral)),
   breaks:ProgramBreak(id, startDate, endDate, reason, createdAt)`;

/** Enough to list programs and pick a session out of one (the calendar). */
const SUMMARY_SELECT = `id, name, isActive, isArchived, sessions:Session(id, name, order)`;

/**
 * `?shape=summary` for callers that only draw names — the calendar builds its
 * "add a session" picker from this and would otherwise pull every exercise in
 * every program to render a dropdown.
 */
export const GET = authedRoute(async ({ userId, db, request }) => {
  const summary = new URL(request.url).searchParams.get("shape") === "summary";

  const { data: programs, error } = await db
    .from("Program")
    .select(summary ? SUMMARY_SELECT : FULL_SELECT)
    .eq("userId", userId)
    .eq("isArchived", false)
    .order("createdAt", { ascending: false });

  if (error) return serverError(error.message);

  // Ephemeral (mid-workout-added) exercises aren't part of the template.
  for (const p of (programs ?? []) as Array<{ sessions?: Array<{ exercises?: Array<{ ephemeral?: boolean }> }> }>) {
    for (const sess of p.sessions ?? []) {
      if (Array.isArray(sess.exercises)) sess.exercises = sess.exercises.filter((e) => !e.ephemeral);
    }
  }

  return NextResponse.json(programs);
});

export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, createProgramSchema);
  if (!body.ok) return body.response;

  const { data: program, error } = await db
    .from("Program")
    .insert({
      userId,
      name: body.data.name,
      description: body.data.description ?? null,
      goal: body.data.goal ?? null,
      isActive: false,
    })
    .select()
    .single();

  if (error) return serverError(error.message);
  return NextResponse.json(program, { status: 201 });
});
