/**
 * Fails if any exercise name in the just-generated session appears in
 * .malvern/recent-exercises.json (case-insensitive, trimmed) — the last
 * repeatWindowWeeks of published sessions, built by history.ts.
 *
 * Usage: npx tsx scripts/malvern-fc/check-repeats.ts <path-to-session.json>
 */

import { readFileSync } from "fs";

const path = process.argv[2];
if (!path) {
  console.error("Usage: npx tsx scripts/malvern-fc/check-repeats.ts <path-to-session.json>");
  process.exit(1);
}

function main() {
  const recent: string[] = JSON.parse(readFileSync(".malvern/recent-exercises.json", "utf-8"));
  const recentSet = new Set(recent.map((n) => n.trim().toLowerCase()));

  const session = JSON.parse(readFileSync(path, "utf-8"));
  const repeats: string[] = [];
  for (const section of session.sections ?? []) {
    for (const ex of section.exercises ?? []) {
      const name = String(ex?.name ?? "");
      if (name.trim() && recentSet.has(name.trim().toLowerCase())) repeats.push(name);
    }
  }

  if (repeats.length > 0) {
    console.error(`Repeated from the recent window: ${repeats.join(", ")}`);
    process.exit(1);
  }
  console.log("No repeats from the recent window.");
}

main();
