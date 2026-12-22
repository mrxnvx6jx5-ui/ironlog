import { NextResponse } from "next/server";
import { authedRoute, badRequest, serverError } from "@/lib/api-route";

/**
 * Exercise overhaul Step 4 Part C item 7/8 (docs/exercise-overhaul.md): the
 * ExerciseAnimation mapping for one exercise, looked up by name — history
 * views (src/app/(dashboard)/history/exercise/[name]/page.tsx) key off the
 * denormalised Exercise.name, not a LibraryExercise id, and that's true
 * whether the exercise is active, archived or legacy (Step 1's "become"
 * rewrote Exercise.name in place when a row changed names, so this is a
 * plain equality lookup — no legacyName fallback needed; see
 * apply-step1-become.ts's own history for why that was made to hold).
 *
 * Returns `{ animation: null }` for no mapping (unmapped exercise, or name
 * not found at all) rather than a 404 — the caller's job is to render
 * nothing, not treat this as an error.
 */
export const GET = authedRoute(async ({ db, request }) => {
  const name = new URL(request.url).searchParams.get("name");
  if (!name) return badRequest("name is required");

  const { data: library, error: libraryError } = await db
    .from("LibraryExercise")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (libraryError) return serverError(libraryError.message);
  if (!library) return NextResponse.json({ animation: null });

  const { data: animation, error: animationError } = await db
    .from("ExerciseAnimation")
    .select("artSource, artSlug")
    .eq("exerciseId", library.id)
    .maybeSingle();
  if (animationError) return serverError(animationError.message);

  return NextResponse.json({ animation: animation ?? null });
});
