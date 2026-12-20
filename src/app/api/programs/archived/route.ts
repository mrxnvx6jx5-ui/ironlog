import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";

// Named rather than `*`: the archived list only ever renders a name, goal,
// completion date and a session/exercise count (see archived/page.tsx) — not
// the full three-levels-deep exercise graph `*` was pulling for every
// archived program, the same over-fetch /api/programs's FULL_SELECT exists
// to avoid.
export const GET = authedRoute(async ({ userId, db }) => {
  const { data: programs, error } = await db
    .from("Program")
    .select(`id, name, goal, completedAt, updatedAt, sessions:Session(id, exercises:Exercise(id))`)
    .eq("userId", userId)
    .eq("isArchived", true)
    .order("updatedAt", { ascending: false });

  if (error) return serverError(error.message);
  return NextResponse.json(programs);
});
