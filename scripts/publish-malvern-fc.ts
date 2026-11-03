/**
 * Publish this week's Malvern FC session — both halves of it (see
 * src/lib/malvern-fc.ts for why there are two):
 *
 *   1. The rich, free-text `MalvernFcSession` row shown on the dedicated
 *      /malvern-fc page — unchanged from before.
 *   2. The REAL, shared `Session` at MALVERN_FC_SESSION_ID — its
 *      WorkoutSections and Exercises, rebuilt fresh so logging it goes
 *      through the normal /log flow (round timer, AMRAP, history, PBs) for
 *      every signed-in athlete.
 *
 * Rebuilt, not edited in place: last week's Exercise rows are marked
 * `ephemeral: true` (same flag mid-workout additions use) rather than
 * deleted — anyone who already logged against them keeps that history, it
 * just drops out of the current template, exactly like any other program
 * replacing its content. Their WorkoutSections ARE deleted; Exercise.sectionId
 * just goes null when that happens (onDelete: SetNull), which is harmless
 * once those rows are ephemeral anyway.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/publish-malvern-fc.ts <path-to-week.json>
 *
 * The JSON file is { weekLabel?, notes?, sections: [{ name, exercises: [{ name, sets?, reps?, notes? }] }] } —
 * the same shape the admin editor and the output contract in the Malvern FC
 * Claude project both use. Requires a working SUPABASE_SERVICE_ROLE_KEY in
 * the environment (see createAdminClient).
 */

import { readFileSync } from "fs";
import { createAdminClient } from "@/lib/supabase/admin";
import { PRIMARY_ATHLETE_EMAIL } from "@/lib/coaching/primary-athlete";
import { normaliseTimedPrescription } from "@/lib/workout/duration";
import { MALVERN_FC_PROGRAM_ID, MALVERN_FC_SESSION_ID, malvernFcContentSchema } from "@/lib/malvern-fc";

type InputExercise = { name: string; sets?: string; reps?: string; notes?: string };
type InputSection = { name: string; exercises?: InputExercise[] };
type Input = { weekLabel?: string | null; notes?: string | null; sections: InputSection[] };

const path = process.argv[2];
if (!path) {
  console.error("Usage: npx tsx --env-file=.env.local scripts/publish-malvern-fc.ts <path-to-week.json>");
  process.exit(1);
}

/** An integer set count from the free-text "sets" field, or 1 for anything else (a changeover note, "", a typo) — never 0, which the logger can't render a set for. */
function parseSets(raw: string | undefined): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

async function main() {
  const raw = readFileSync(path, "utf-8");
  const input = JSON.parse(raw) as Input;

  if (!Array.isArray(input.sections) || input.sections.length === 0) {
    console.error("The JSON file must have a non-empty \"sections\" array.");
    process.exit(1);
  }

  // The same validator the admin PUT route and validate-session.ts use —
  // one schema, so a week that passes here is guaranteed to pass there too.
  // Length/count limits only; the non-empty-sections check above is this
  // script's own, since an EMPTY but otherwise valid week is a legitimate
  // admin-editor state that just isn't a legitimate thing to publish.
  const validated = malvernFcContentSchema.safeParse({
    weekLabel: input.weekLabel ?? null,
    notes: input.notes ?? null,
    sections: input.sections,
  });
  if (!validated.success) {
    console.error("Invalid session JSON:", validated.error.message);
    process.exit(1);
  }

  const sections = input.sections
    .filter((s) => s.name?.trim())
    .map((s) => ({
      name: s.name.trim(),
      exercises: (s.exercises ?? [])
        .filter((e) => e.name?.trim())
        .map((e) => ({
          name: e.name.trim(),
          sets: e.sets ?? "",
          reps: e.reps ?? "",
          notes: e.notes ?? "",
        })),
    }));

  const db = createAdminClient();

  // --- Half 1: the free-text brief, unchanged from before. ---
  const { data: brief, error: briefError } = await db
    .from("MalvernFcSession")
    .upsert({
      id: "current",
      weekLabel: input.weekLabel?.trim() || null,
      notes: input.notes?.trim() || null,
      sections,
      updatedAt: new Date().toISOString(),
    })
    .select(`"weekLabel", "updatedAt"`)
    .single();
  if (briefError) {
    console.error("Failed to publish the brief:", briefError.message);
    process.exit(1);
  }

  // --- Half 2: the real, loggable session. ---
  const { data: owner, error: ownerError } = await db
    .from("User")
    .select("id")
    .ilike("email", PRIMARY_ATHLETE_EMAIL)
    .maybeSingle();
  if (ownerError) { console.error(ownerError.message); process.exit(1); }
  if (!owner) { console.error(`No user found with email ${PRIMARY_ATHLETE_EMAIL} to own the shared program.`); process.exit(1); }

  const { error: programError } = await db.from("Program").upsert({
    id: MALVERN_FC_PROGRAM_ID,
    userId: owner.id,
    name: "Malvern FC",
    isActive: true,
    isArchived: false,
    isShared: true,
  });
  if (programError) { console.error("Failed to upsert the shared program:", programError.message); process.exit(1); }

  const { error: sessionError } = await db.from("Session").upsert({
    id: MALVERN_FC_SESSION_ID,
    programId: MALVERN_FC_PROGRAM_ID,
    name: "Malvern FC",
    dayOfWeek: 2, // Tuesday
    order: 0,
  });
  if (sessionError) { console.error("Failed to upsert the shared session:", sessionError.message); process.exit(1); }

  // Preserve history: last week's exercises drop out of the template rather
  // than being deleted. WorkoutLog/SetLog rows already logged against them
  // are untouched either way.
  const { error: archiveError } = await db
    .from("Exercise")
    .update({ ephemeral: true })
    .eq("sessionId", MALVERN_FC_SESSION_ID)
    .eq("ephemeral", false);
  if (archiveError) { console.error("Failed to archive last week's exercises:", archiveError.message); process.exit(1); }

  // Sections are rebuilt from scratch — nothing references a WorkoutSection
  // except Exercise.sectionId, which just goes null on delete (SetNull).
  const { error: deleteSectionsError } = await db
    .from("WorkoutSection")
    .delete()
    .eq("sessionId", MALVERN_FC_SESSION_ID);
  if (deleteSectionsError) { console.error("Failed to clear last week's sections:", deleteSectionsError.message); process.exit(1); }

  let exerciseCount = 0;
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const { data: workoutSection, error: sectionError2 } = await db
      .from("WorkoutSection")
      .insert({
        sessionId: MALVERN_FC_SESSION_ID,
        name: section.name,
        type: section.exercises.length > 1 ? "superset" : "reps",
        order: i,
      })
      .select("id")
      .single();
    if (sectionError2) { console.error(`Failed to create section "${section.name}":`, sectionError2.message); process.exit(1); }

    if (section.exercises.length === 0) continue;

    const rows = section.exercises.map((ex, j) => {
      // "Station N: " names which spot in the room, not the movement, and
      // the room rotates who stands where week to week. Stripped from the
      // loggable name only (the brief on /malvern-fc keeps it verbatim) so
      // PBs and history key on the movement's own name consistently rather
      // than fragmenting every time the rotation reshuffles.
      const loggableName = ex.name.replace(/^station\s*\d+:\s*/i, "").trim() || ex.name;
      const normalised = normaliseTimedPrescription({ reps: ex.reps, durationSeconds: null, notes: ex.notes }, loggableName);
      return {
        sessionId: MALVERN_FC_SESSION_ID,
        sectionId: workoutSection.id,
        name: loggableName,
        libraryExerciseId: null,
        role: "accessory",
        sets: parseSets(ex.sets),
        warmupSets: 0,
        reps: normalised.reps,
        durationSeconds: normalised.durationSeconds,
        perSide: normalised.perSide,
        loadTarget: null,
        notes: normalised.notes || null,
        order: j,
        ephemeral: false,
      };
    });
    const { error: exercisesError } = await db.from("Exercise").insert(rows);
    if (exercisesError) { console.error(`Failed to create exercises for "${section.name}":`, exercisesError.message); process.exit(1); }
    exerciseCount += rows.length;
  }

  console.log(
    `Published "${brief.weekLabel ?? "this week"}" — ${sections.length} section(s), ${exerciseCount} exercise(s), updated ${brief.updatedAt}.\n` +
    `Loggable at session ${MALVERN_FC_SESSION_ID} (/log?sessionId=${MALVERN_FC_SESSION_ID}).`,
  );
}

main();
