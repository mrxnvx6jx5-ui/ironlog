/**
 * Remediate one athlete's ACTIVE program against three rules (see
 * .claude/skills/program-designer/SKILL.md §12 and
 * src/lib/workout/duration.ts#normaliseTimedPrescription):
 *
 *   1. An "amrap" section has more than one exercise, and every exercise in
 *      it is rep-based (no exercise resolves to timed).
 *   2. A timed + per-side exercise has durationSeconds AND perSide correctly
 *      stored, not just implied by text.
 *   3. Every timed exercise has durationSeconds stored, not left sitting
 *      unparsed in the reps string.
 *
 * These are now enforced going forward at every point an Exercise row is
 * created (POST /api/ai/[id], /api/workouts, /api/sessions/[id]/exercises,
 * /api/freestyle — see the shared normaliseTimedPrescription). This script is
 * for what those checks can't reach: rows that were already written before
 * the fix, by the two bugs it corrects —
 *   - the AI-generation accept route (POST /api/ai/[id]) computed
 *     durationSeconds/perSide correctly in the draft and then dropped both
 *     fields when writing the real Exercise rows;
 *   - the manual "Add exercise" form (POST /api/workouts) never computed
 *     them at all.
 *
 * Rules 2 and 3 are mechanical and safe to auto-fix: normaliseTimedPrescription
 * is a pure function of (reps, durationSeconds, notes, name), so re-running it
 * against a row's CURRENT values and writing back only what changed is
 * idempotent — run it twice and the second run changes nothing.
 *
 * Rule 1 is NOT auto-fixed. Deciding what to add to a one-exercise AMRAP, or
 * whether to change its type, is a programming decision — this script only
 * ever reports a violation of rule 1, never rewrites section structure or
 * exercise membership.
 *
 * Usage:
 *   npx tsx scripts/remediate-timed-exercises.ts <email> [--fix]
 *
 * Without --fix this is entirely read-only (an audit). With --fix, rules 2/3
 * violations are written back; rule 1 violations are still only printed.
 *
 * Requires a working SUPABASE_SERVICE_ROLE_KEY in the environment — this uses
 * the same admin client every API route uses, so RLS does not apply and every
 * read/write below is scoped by userId exactly the way a route would scope it.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { normaliseTimedPrescription } from "@/lib/workout/duration";

const email = process.argv[2];
const fix = process.argv.includes("--fix");

if (!email) {
  console.error("Usage: npx tsx scripts/remediate-timed-exercises.ts <email> [--fix]");
  process.exit(1);
}

type ExerciseRow = {
  id: string;
  sessionId: string;
  sectionId: string | null;
  name: string;
  reps: string;
  durationSeconds: number | null;
  perSide: boolean;
  notes: string | null;
};
type SectionRow = { id: string; sessionId: string; name: string; type: string };
type SessionRow = { id: string; name: string };

async function main() {
  const db = createAdminClient();

  const { data: user, error: userErr } = await db
    .from("User")
    .select("id, email")
    .ilike("email", email)
    .maybeSingle();
  if (userErr) throw new Error(`User lookup failed: ${userErr.message}`);
  if (!user) {
    console.error(`No User row for ${email}. Nothing to remediate.`);
    process.exit(1);
  }
  const userId = user.id as string;
  console.log(`Athlete: ${email} (${userId})`);

  const { data: programs, error: progErr } = await db
    .from("Program")
    .select("id, name")
    .eq("userId", userId)
    .eq("isActive", true);
  if (progErr) throw new Error(`Program lookup failed: ${progErr.message}`);
  if (!programs || programs.length === 0) {
    console.log("No active program. Nothing to remediate.");
    return;
  }

  for (const program of programs as Array<{ id: string; name: string }>) {
    console.log(`\n=== Active program: "${program.name}" (${program.id}) ===`);

    const { data: sessions, error: sessErr } = await db
      .from("Session")
      .select("id, name")
      .eq("programId", program.id);
    if (sessErr) throw new Error(sessErr.message);
    const sessionIds = (sessions ?? []).map((s) => (s as SessionRow).id);
    if (sessionIds.length === 0) {
      console.log("  No sessions. Nothing to remediate.");
      continue;
    }
    const sessionName = new Map((sessions as SessionRow[]).map((s) => [s.id, s.name]));

    const { data: sections, error: secErr } = await db
      .from("WorkoutSection")
      .select("id, sessionId, name, type")
      .in("sessionId", sessionIds);
    if (secErr) throw new Error(secErr.message);
    const sectionById = new Map((sections as SectionRow[]).map((s) => [s.id, s]));

    const { data: exercises, error: exErr } = await db
      .from("Exercise")
      .select("id, sessionId, sectionId, name, reps, durationSeconds, perSide, notes")
      .in("sessionId", sessionIds)
      .eq("ephemeral", false);
    if (exErr) throw new Error(exErr.message);
    const rows = (exercises ?? []) as ExerciseRow[];

    // ---- Rule 1: AMRAP structure (report only) ----
    const bySection = new Map<string, ExerciseRow[]>();
    for (const ex of rows) {
      if (!ex.sectionId) continue;
      const list = bySection.get(ex.sectionId) ?? [];
      list.push(ex);
      bySection.set(ex.sectionId, list);
    }
    let amrapViolations = 0;
    for (const [sectionId, secExercises] of bySection) {
      const section = sectionById.get(sectionId);
      if (!section || section.type !== "amrap") continue;
      const label = `${sessionName.get(section.sessionId) ?? "?"} / "${section.name}"`;
      if (secExercises.length <= 1) {
        amrapViolations++;
        console.log(`  [RULE 1 — needs a human] ${label} has only ${secExercises.length} exercise — AMRAP needs more than one. NOT auto-fixed.`);
      }
      const timedInAmrap = secExercises.filter((e) => {
        const n = normaliseTimedPrescription({ reps: e.reps, durationSeconds: e.durationSeconds, notes: e.notes }, e.name);
        return n.durationSeconds !== null;
      });
      if (timedInAmrap.length > 0) {
        amrapViolations++;
        console.log(`  [RULE 1 — needs a human] ${label} has ${timedInAmrap.length} timed exercise(s) (${timedInAmrap.map((e) => e.name).join(", ")}) — AMRAP exercises must be rep-based. NOT auto-fixed.`);
      }
    }
    if (amrapViolations === 0) console.log("  Rule 1 (AMRAP structure): no violations.");

    // ---- Rules 2/3: timed + per-side entries (mechanical, fixable) ----
    let timingFixes = 0;
    for (const ex of rows) {
      const normalised = normaliseTimedPrescription(
        { reps: ex.reps, durationSeconds: ex.durationSeconds, notes: ex.notes },
        ex.name,
      );
      const changed =
        normalised.durationSeconds !== ex.durationSeconds ||
        normalised.perSide !== ex.perSide ||
        normalised.reps !== ex.reps ||
        (normalised.notes ?? null) !== ex.notes;
      if (!changed) continue;

      timingFixes++;
      console.log(
        `  [RULE 2/3] ${ex.name}: ` +
          `reps "${ex.reps}"->"${normalised.reps}", ` +
          `durationSeconds ${ex.durationSeconds}->${normalised.durationSeconds}, ` +
          `perSide ${ex.perSide}->${normalised.perSide}` +
          (normalised.notes !== ex.notes ? `, notes ${JSON.stringify(ex.notes)}->${JSON.stringify(normalised.notes)}` : ""),
      );

      if (fix) {
        const { error: updateErr } = await db
          .from("Exercise")
          .update({
            reps: normalised.reps,
            durationSeconds: normalised.durationSeconds,
            perSide: normalised.perSide,
            notes: normalised.notes ?? null,
          })
          .eq("id", ex.id);
        if (updateErr) throw new Error(`Update failed for ${ex.id}: ${updateErr.message}`);
      }
    }
    if (timingFixes === 0) console.log("  Rules 2/3 (timed + per-side entries): no fixes needed.");
    else console.log(`  Rules 2/3: ${timingFixes} exercise(s) ${fix ? "fixed" : "would be fixed (run with --fix)"}.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
