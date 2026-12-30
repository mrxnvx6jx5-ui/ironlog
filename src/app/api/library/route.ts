import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";

/** The active exercise library — the only exercises a user may add to a session. */
export const GET = authedRoute(async ({ db }) => {
  const { data, error } = await db
    .from("LibraryExercise")
    .select("id, name, category, muscleGroup, equipment, disciplines")
    .eq("isActive", true)
    .eq("isArchived", false)
    .order("name", { ascending: true });

  if (error) return serverError(error.message);
  return NextResponse.json({ exercises: data ?? [] });
});
