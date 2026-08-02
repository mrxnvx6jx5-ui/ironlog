import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";

const patchSchema = z.object({
  action: z.enum(["activate", "complete", "archive", "restore"]),
});

export const PATCH = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const body = await parseBody(request, patchSchema, "Invalid action");
  if (!body.ok) return body.response;

  const { data: existing } = await db
    .from("Program")
    .select("id, isActive, isArchived")
    .eq("id", params.id)
    .eq("userId", userId)
    .single();

  if (!existing) return badRequest("Not found", 404);

  const updates: Record<string, unknown> = {};
  switch (body.data.action) {
    case "activate":
      updates.isActive = true;
      updates.isArchived = false;
      updates.completedAt = null;
      break;
    case "complete":
      updates.isActive = false;
      updates.completedAt = new Date().toISOString();
      break;
    case "archive":
      updates.isActive = false;
      updates.isArchived = true;
      break;
    case "restore":
      updates.isArchived = false;
      updates.isActive = false;
      break;
  }

  const { data: program, error } = await db
    .from("Program")
    .update(updates)
    .eq("id", params.id)
    .eq("userId", userId)
    .select()
    .single();

  if (error) return serverError(error.message);

  // Archiving or completing a program pulls its sessions off the calendar.
  if (body.data.action === "archive" || body.data.action === "complete") {
    const { data: sess } = await db.from("Session").select("id").eq("programId", params.id);
    const ids = (sess ?? []).map((s) => s.id);
    if (ids.length > 0) {
      await db.from("ScheduledSession").delete().eq("userId", userId).in("sessionId", ids);
    }
  }

  return NextResponse.json(program);
});

export const DELETE = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const { data: program } = await db
    .from("Program")
    .select("id")
    .eq("id", params.id)
    .eq("userId", userId)
    .single();

  if (!program) return badRequest("Not found", 404);

  // Session ids, so WorkoutLogs can be cascaded by hand.
  const { data: sessions } = await db.from("Session").select("id").eq("programId", params.id);
  const sessionIds = sessions?.map((s) => s.id) ?? [];

  // SetLogs cascade from WorkoutLog automatically. Scoped by userId as well as
  // session — the program is the caller's, but a delete this broad shouldn't
  // rely on that being the only thing keeping it narrow.
  if (sessionIds.length > 0) {
    await db.from("WorkoutLog").delete().eq("userId", userId).in("sessionId", sessionIds);
  }

  // Sessions and Exercises cascade via DB constraints.
  const { error } = await db.from("Program").delete().eq("id", params.id).eq("userId", userId);
  if (error) return serverError(error.message);

  return new NextResponse(null, { status: 204 });
});
