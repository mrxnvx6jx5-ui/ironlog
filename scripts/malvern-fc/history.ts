/**
 * Collect exercise names from the last `repeatWindowWeeks` of published
 * Malvern FC sessions, for check-repeats.ts to compare the new week
 * against — so the generator doesn't repeat last week's circuit, or the
 * week before.
 *
 * Usage: npx tsx scripts/malvern-fc/history.ts
 * Reads .malvern/rules.json for repeatWindowWeeks — run fetch-rules.ts first.
 * Session files are named sessions/malvern-fc/<YYYY-MM-DD>.json.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";

const SESSIONS_DIR = "sessions/malvern-fc";

function main() {
  const rules = JSON.parse(readFileSync(".malvern/rules.json", "utf-8"));
  const windowWeeks: number = rules.repeatWindowWeeks ?? 4;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - windowWeeks * 7);

  const files = existsSync(SESSIONS_DIR)
    ? readdirSync(SESSIONS_DIR).filter((f) => f.endsWith(".json") && !f.endsWith(".stations.json"))
    : [];

  const names = new Set<string>();
  let consideredFiles = 0;
  for (const file of files) {
    const dateKey = file.replace(/\.json$/, "");
    const date = new Date(`${dateKey}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date < cutoff) continue;
    consideredFiles++;

    const content = JSON.parse(readFileSync(join(SESSIONS_DIR, file), "utf-8"));
    for (const section of content.sections ?? []) {
      for (const exercise of section.exercises ?? []) {
        const name = String(exercise?.name ?? "").trim().toLowerCase();
        if (name) names.add(name);
      }
    }
  }

  mkdirSync(".malvern", { recursive: true });
  writeFileSync(".malvern/recent-exercises.json", JSON.stringify([...names], null, 2));
  console.log(
    `${names.size} recent exercise name(s) across ${consideredFiles} of ${files.length} published week(s) (window: ${windowWeeks} weeks).`,
  );
}

main();
