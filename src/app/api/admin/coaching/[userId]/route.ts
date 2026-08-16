import { NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { adminRoute } from "@/lib/admin/route";
import { badRequest } from "@/lib/api-route";
import { ageBand, deloadCadence } from "@/lib/coaching/bands";
import { weeksForProgram } from "@/lib/programs/week-focus";

/**
 * How the coaching methodology resolves for ONE athlete.
 *
 * The all-users screen shows the rules; this shows what those rules actually
 * come out as for a given person — which age band they fall in, what their
 * deload cadence is, which constraints override the defaults, and what their
 * live blocks are doing week by week.
 *
 * Injury and health text IS shown here, unlike the register, because that is
 * the point of the screen: those fields override every other rule in the
 * methodology, and an admin checking the coach's behaviour needs to see what
 * it is being told to work around.
 */
export const GET = adminRoute<{ userId: string }>(async ({ db, params }) => {
  const userId = decodeURIComponent(params.userId ?? "").trim();
  if (!userId) return badRequest("A user id is required");

  const [{ data: prefs }, { data: programs }] = await Promise.all([
    db.from("UserPreferences").select("*").eq("userId", userId).maybeSingle(),
    db
      .from("Program")
      .select('id, name, description, "weekFocus", isActive, isArchived, completedAt, createdAt')
      .eq("userId", userId)
      .eq("isArchived", false)
      .order("createdAt", { ascending: false }),
  ]);

  const clerk = await clerkClient();
  let email: string | null = null;
  try {
    const user = await clerk.users.getUser(userId);
    email = user.primaryEmailAddress?.emailAddress ?? null;
  } catch {
    // A preferences row can outlive its Clerk identity; the rest is still useful.
  }

  const p = (prefs ?? null) as Record<string, unknown> | null;
  const age = (p?.ageYears as number | null) ?? null;

  const blocks = ((programs ?? []) as Array<Record<string, unknown>>).map((prog) => ({
    id: prog.id as string,
    name: prog.name as string,
    isActive: Boolean(prog.isActive),
    // Declared where the generator stated it, derived from the prose otherwise —
    // the same resolution the calendar uses, so this screen agrees with it.
    weeks: weeksForProgram(prog.weekFocus, prog.description as string | null),
  }));

  return NextResponse.json({
    userId,
    email,
    hasPreferences: Boolean(p),
    resolved: {
      sex: (p?.sex as string | null) ?? null,
      ageYears: age,
      ageBand: ageBand(age),
      deloadCadence: deloadCadence(age),
      experienceLevel: (p?.experienceLevel as string | null) ?? null,
      primaryGoal: (p?.primaryGoal as string | null) ?? null,
      daysPerWeek: (p?.daysPerWeek as number | null) ?? null,
      sessionLengthMin: (p?.sessionLengthMin as number | null) ?? null,
      equipment: (p?.equipment as string | null) ?? null,
      homeEquipment: (p?.homeEquipment as string[] | null) ?? null,
      repRangeStyle: (p?.repRangeStyle as string | null) ?? null,
      focusMuscleGroups: (p?.focusMuscleGroups as string[] | null) ?? null,
      trainingQualities: (p?.trainingQualities as string[] | null) ?? null,
      bodyweightKg: (p?.bodyweightKg as number | null) ?? null,
    },
    overrides: {
      injuries: (p?.injuries as string | null) ?? null,
      pastInjuries: (p?.pastInjuries as string | null) ?? null,
      healthConditions: (p?.healthConditions as string | null) ?? null,
      avoidedExercises: (p?.avoidedExercises as string | null) ?? null,
      preferredExercises: (p?.preferredExercises as string | null) ?? null,
      constraints: (p?.constraints as string | null) ?? null,
    },
    blocks,
  });
});
