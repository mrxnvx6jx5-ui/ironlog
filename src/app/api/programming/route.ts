import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";

type ExerciseRow = {
  name: string;
  sets: number | null;
  session: { id: string; name: string; program: { name: string; isArchived: boolean } | null } | null;
};

/**
 * Every exercise the athlete has programmed in a live block, with how much of
 * it is prescribed. The index for the programming screens.
 *
 * Archived and completed programs are excluded — this screen is about work
 * that is still meant to happen, not a record of everything ever written.
 */
export const GET = authedRoute(async ({ userId, db }) => {
  const { data, error } = await db
    .from("Exercise")
    .select("name, sets, session:Session!inner(id, name, program:Program!inner(name, isArchived, userId))")
    .eq("session.program.userId", userId)
    .eq("session.program.isArchived", false)
    .eq("ephemeral", false);

  if (error) return serverError(error.message);

  const byName = new Map<string, { name: string; prescriptions: number; sets: number; sessions: Set<string> }>();
  for (const row of (data ?? []) as unknown as ExerciseRow[]) {
    const name = row.name?.trim();
    if (!name || !row.session) continue;
    const entry = byName.get(name) ?? { name, prescriptions: 0, sets: 0, sessions: new Set<string>() };
    entry.prescriptions += 1;
    entry.sets += Math.max(0, row.sets ?? 0);
    entry.sessions.add(row.session.name);
    byName.set(name, entry);
  }

  const exercises = Array.from(byName.values())
    .map((e) => ({ name: e.name, prescriptions: e.prescriptions, setsPerCycle: e.sets, sessions: Array.from(e.sessions) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return NextResponse.json({ exercises });
});
