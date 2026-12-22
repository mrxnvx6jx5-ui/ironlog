import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";
import { assertSessionOwner } from "@/lib/api-session";
import { readSessionOutcome, suggestExtras, type SessionExercise } from "@/lib/workout/extras";
import { equipmentLabel, type LibraryItem } from "@/lib/workout/substitutions";

/**
 * Extra exercises worth adding to this session, ranked against what the session
 * is *for* (see lib/workout/extras.ts for the reasoning).
 *
 * Server-side rather than in the client, for two reasons: the ranking needs the
 * athlete's preferences (what they want prioritised, what they won't do), and
 * doing it here means the phone gets eight scored rows instead of the whole
 * catalogue plus the logic to sort it.
 *
 * Exercises added earlier in this same workout are deliberately included when
 * reading the session — an extra that's already been added is part of today,
 * and offering it a second time is the obvious way for this to look broken.
 */
export const GET = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const owns = await assertSessionOwner(db, params.id, userId);
  if (!owns.ok) return owns.response;

  const limitParam = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 20) : 8;

  const [exercisesRes, libraryRes, prefsRes] = await Promise.all([
    db
      .from("Exercise")
      .select("name, role, sets, reps, libraryExerciseId, library:LibraryExercise(category, muscleGroup, equipment)")
      .eq("sessionId", params.id)
      .order("order", { ascending: true }),
    db
      .from("LibraryExercise")
      .select("id, name, category, muscleGroup, equipment")
      .eq("isActive", true),
    db
      .from("UserPreferences")
      .select("focusMuscleGroups, avoidedExercises, avoidedExerciseIds")
      .eq("userId", userId)
      .maybeSingle(),
  ]);

  if (exercisesRes.error) return serverError(exercisesRes.error.message);
  if (libraryRes.error) return serverError(libraryRes.error.message);

  const exercises = (exercisesRes.data ?? []) as unknown as SessionExercise[];
  const library = (libraryRes.data ?? []) as unknown as LibraryItem[];
  const prefs = (prefsRes.data ?? null) as {
    focusMuscleGroups?: string[] | null;
    // avoidedExercises: superseded free text, still read so an athlete who
    // hasn't re-picked in the new ExercisePicker doesn't silently lose it.
    avoidedExercises?: string | null;
    avoidedExerciseIds?: string[] | null;
  } | null;

  const outcome = readSessionOutcome({ exercises });
  const suggestions = suggestExtras(outcome, library, {
    focusMuscleGroups: prefs?.focusMuscleGroups ?? [],
    avoid: prefs?.avoidedExercises ?? null,
    avoidIds: prefs?.avoidedExerciseIds ?? [],
    limit,
  });

  return NextResponse.json({
    outcome: {
      label: outcome.label,
      modality: outcome.modality,
      intensity: outcome.intensity,
      emphasis: outcome.emphasis.slice(0, 3),
    },
    // Flattened for the client: it renders a row, not a nested object graph.
    suggestions: suggestions.map((s) => ({
      id: s.exercise.id,
      name: s.exercise.name,
      category: s.exercise.category,
      muscleGroup: s.exercise.muscleGroup,
      equipment: s.exercise.equipment,
      equipmentLabel: equipmentLabel(s.exercise.equipment),
      kind: s.kind,
      reason: s.reason,
      sets: s.prescription.sets,
      reps: s.prescription.reps,
      durationSeconds: s.prescription.durationSeconds ?? null,
      restSeconds: s.prescription.restSeconds,
    })),
  });
});
