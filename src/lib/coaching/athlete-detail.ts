import { ageBand, deloadCadence } from "@/lib/coaching/bands";
import { weeksForProgram, type WeekFocus } from "@/lib/programs/week-focus";

/**
 * How the coaching methodology resolves for one athlete.
 *
 * Shared by the dynamic admin route and the fixed primary-athlete route so the
 * two cannot report differently about the same person — the whole value of the
 * screen is that it says what the coach will actually do.
 */

export type AthleteCoaching = {
  userId: string;
  email: string | null;
  hasPreferences: boolean;
  resolved: {
    sex: string | null;
    ageYears: number | null;
    ageBand: string;
    deloadCadence: string;
    experienceLevel: string | null;
    primaryGoal: string | null;
    daysPerWeek: number | null;
    sessionLengthMin: number | null;
    equipment: string | null;
    homeEquipment: string[] | null;
    repRangeStyle: string | null;
    focusMuscleGroups: string[] | null;
    trainingQualities: string[] | null;
    improvementFocus: string | null;
    bodyweightKg: number | null;
  };
  overrides: {
    injuries: string | null;
    pastInjuries: string | null;
    healthConditions: string | null;
    avoidedExercises: string | null;
    preferredExercises: string | null;
    constraints: string | null;
  };
  blocks: Array<{ id: string; name: string; isActive: boolean; weeks: WeekFocus[] }>;
};

/**
 * The slice of the Supabase builder this file uses. Typed rather than cast:
 * the chain is thenable, so it needs to be both callable and awaitable.
 */
type Chain = PromiseLike<{ data: unknown }> & {
  select: (cols: string) => Chain;
  eq: (col: string, value: unknown) => Chain;
  order: (col: string, opts: { ascending: boolean }) => Chain;
  maybeSingle: () => PromiseLike<{ data: unknown }>;
};

type Db = { from: (table: string) => Chain };

export async function buildAthleteCoaching(
  db: unknown,
  userId: string,
  email: string | null,
): Promise<AthleteCoaching> {
  const client = db as Db;

  const [{ data: prefs }, { data: programs }] = await Promise.all([
    client.from("UserPreferences").select("*").eq("userId", userId).maybeSingle(),
    client
      .from("Program")
      .select('id, name, description, "weekFocus", isActive, isArchived, completedAt, createdAt')
      .eq("userId", userId)
      .eq("isArchived", false)
      .order("createdAt", { ascending: false }),
  ]);

  const p = (prefs ?? null) as Record<string, unknown> | null;
  const age = (p?.ageYears as number | null) ?? null;

  const blocks = ((programs ?? []) as Array<Record<string, unknown>>).map((prog) => ({
    id: prog.id as string,
    name: prog.name as string,
    isActive: Boolean(prog.isActive),
    // Declared where the generator stated it, derived from the prose otherwise
    // — the same resolution the calendar uses, so this screen agrees with it.
    weeks: weeksForProgram(prog.weekFocus, prog.description as string | null),
  }));

  return {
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
      improvementFocus: (p?.improvementFocus as string | null) ?? null,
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
  };
}
