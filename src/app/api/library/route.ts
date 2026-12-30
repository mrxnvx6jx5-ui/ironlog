import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";
import { readAllPages } from "@/lib/programs/library-reader";

/** The active exercise library — the only exercises a user may add to a session. */
export const GET = authedRoute(async ({ db }) => {
  // Paged (docs/admin-ui.md finding #1 / "close to breaking") — a single
  // request silently truncates at 1,000 rows. The active+unarchived set is
  // ~920 today, so this still costs exactly one round trip; see
  // src/lib/programs/library-reader.ts.
  const { data, error } = await readAllPages((from, to) =>
    db
      .from("LibraryExercise")
      .select("id, name, category, muscleGroup, equipment, disciplines")
      .eq("isActive", true)
      .eq("isArchived", false)
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );

  if (error) return serverError(error.message);
  return NextResponse.json({ exercises: data ?? [] });
});
