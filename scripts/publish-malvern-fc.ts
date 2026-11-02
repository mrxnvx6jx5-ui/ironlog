/**
 * Publish this week's Malvern FC session — the shared, read-only session
 * every signed-in athlete sees the same copy of (see src/lib/malvern-fc.ts).
 *
 * Writes straight to the one MalvernFcSession row via the admin Supabase
 * client, the same path the admin editor's PUT uses, so there's exactly one
 * way this content ever gets written. This is the usual path: Hamish asks
 * Claude Code to pull the week from his separate Malvern FC Claude project
 * and run this, rather than typing it into the admin page by hand.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/publish-malvern-fc.ts <path-to-week.json>
 *
 * The JSON file is { weekLabel?, notes?, sections: [{ name, exercises: [{ name, sets?, reps?, notes? }] }] }.
 * Requires a working SUPABASE_SERVICE_ROLE_KEY in the environment (see createAdminClient).
 */

import { readFileSync } from "fs";
import { createAdminClient } from "@/lib/supabase/admin";

type InputExercise = { name: string; sets?: string; reps?: string; notes?: string };
type InputSection = { name: string; exercises?: InputExercise[] };
type Input = { weekLabel?: string | null; notes?: string | null; sections: InputSection[] };

const path = process.argv[2];
if (!path) {
  console.error("Usage: npx tsx --env-file=.env.local scripts/publish-malvern-fc.ts <path-to-week.json>");
  process.exit(1);
}

async function main() {
  const raw = readFileSync(path, "utf-8");
  const input = JSON.parse(raw) as Input;

  if (!Array.isArray(input.sections) || input.sections.length === 0) {
    console.error("The JSON file must have a non-empty \"sections\" array.");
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
  const { data, error } = await db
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

  if (error) {
    console.error("Failed to publish:", error.message);
    process.exit(1);
  }

  console.log(`Published "${data.weekLabel ?? "this week"}" — ${sections.length} section(s), updated ${data.updatedAt}.`);
}

main();
