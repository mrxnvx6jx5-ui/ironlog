/**
 * The deterministic gate on a generated session — does
 * sessions/malvern-fc/<date>.json actually match `malvernFcContentSchema`
 * (src/lib/malvern-fc.ts), the SAME schema the admin PUT route and the
 * publish script enforce. Claude's own report that its output passed is
 * never trusted; this is what actually decides, run independently after
 * the generation step finishes.
 *
 * Usage: npx tsx scripts/malvern-fc/validate-session.ts <path-to-session.json>
 */

import { readFileSync } from "fs";
import { malvernFcContentSchema } from "@/lib/malvern-fc";

const path = process.argv[2];
if (!path) {
  console.error("Usage: npx tsx scripts/malvern-fc/validate-session.ts <path-to-session.json>");
  process.exit(1);
}

function main() {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf-8"));
  } catch (e) {
    console.error(`Could not read/parse ${path}:`, (e as Error).message);
    process.exit(1);
  }

  const result = malvernFcContentSchema.safeParse(raw);
  if (!result.success) {
    console.error(`${path} failed validation:`);
    console.error(JSON.stringify(result.error.flatten(), null, 2));
    process.exit(1);
  }

  if (result.data.sections.length === 0) {
    console.error(`${path} has no sections — an empty week isn't a publishable one.`);
    process.exit(1);
  }

  console.log(`${path} is valid — ${result.data.sections.length} section(s).`);
}

main();
