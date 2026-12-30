import { NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { adminRoute } from "@/lib/admin/route";
import { serverError } from "@/lib/api-route";
import { methodologySections } from "@/lib/coaching/methodology";
import { ageBand, deloadCadence } from "@/lib/coaching/bands";

type PrefRow = {
  userId: string;
  sex: string | null;
  ageYears: number | null;
  daysPerWeek: number | null;
  sessionLengthMin: number | null;
  equipment: string | null;
  experienceLevel: string | null;
  primaryGoal: string | null;
  injuries: string | null;
  healthConditions: string | null;
  preferredExercises: string | null;
  /// docs/program-creation.md's usual exercise types — raw stored ids; the
  /// screen maps them to training-types.ts's labels and the "Weights
  /// (default)" fallback (docs/admin-ui.md).
  trainingTypes: string[] | null;
};

/**
 * The coaching methodology, plus how it resolves for each athlete.
 *
 * The methodology is read from the same constant the generator interpolates,
 * so this screen shows what the model was actually told — not a summary
 * maintained alongside it and drifting.
 */
export const GET = adminRoute(async ({ db }) => {
  const { data: prefs, error } = await db
    .from("UserPreferences")
    .select(
      "userId, sex, ageYears, daysPerWeek, sessionLengthMin, equipment, experienceLevel, primaryGoal, injuries, healthConditions, preferredExercises, trainingTypes",
    );
  // docs/admin-ui.md finding #9: this used to return 200 with the error
  // embedded in the body, which the screen never read — a failure looked
  // like "no athletes" rather than a failure.
  if (error) return serverError(error.message);

  const clerk = await clerkClient();
  const { data: clerkUsers } = await clerk.users.getUserList({ limit: 200 });
  const emailById = new Map(
    clerkUsers.map((u) => [u.id, u.primaryEmailAddress?.emailAddress ?? null]),
  );

  const athletes = ((prefs ?? []) as PrefRow[]).map((p) => ({
    userId: p.userId,
    email: emailById.get(p.userId) ?? null,
    sex: p.sex,
    ageYears: p.ageYears,
    ageBand: ageBand(p.ageYears),
    deloadCadence: deloadCadence(p.ageYears),
    daysPerWeek: p.daysPerWeek,
    sessionLengthMin: p.sessionLengthMin,
    equipment: p.equipment,
    experienceLevel: p.experienceLevel,
    primaryGoal: p.primaryGoal,
    trainingTypes: p.trainingTypes,
    // Flags rather than the text: this screen is a register of who has
    // constraints the coach must honour, not a place to read medical detail.
    hasInjuries: Boolean(p.injuries?.trim()),
    hasHealthConditions: Boolean(p.healthConditions?.trim()),
    hasStandingBrief: Boolean(p.preferredExercises?.trim()),
  })).sort((a, b) => (a.email ?? "").localeCompare(b.email ?? ""));

  return NextResponse.json({
    sections: methodologySections(),
    athletes,
  });
});
