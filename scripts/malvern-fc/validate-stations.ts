/**
 * CLI wrapper around checkStationClashes (src/lib/malvern-fc-stations.ts —
 * the actual rules live there and are unit-tested there).
 *
 * Usage: npx tsx scripts/malvern-fc/validate-stations.ts <session.json> <stations.json>
 * Reads .malvern/rules.json for the equipment list (fetch-rules.ts first),
 * and MALVERN_ATHLETES from the environment for the requested-count check
 * (set by the generate workflow; the check is skipped if it's unset).
 */

import { readFileSync } from "fs";
import { checkStationClashes } from "@/lib/malvern-fc-stations";

const [sessionPath, stationsPath] = process.argv.slice(2);
if (!sessionPath || !stationsPath) {
  console.error("Usage: npx tsx scripts/malvern-fc/validate-stations.ts <session.json> <stations.json>");
  process.exit(1);
}

function main() {
  const rules = JSON.parse(readFileSync(".malvern/rules.json", "utf-8"));
  const session = JSON.parse(readFileSync(sessionPath, "utf-8"));
  const stations = JSON.parse(readFileSync(stationsPath, "utf-8"));
  const requestedAthletes = process.env.MALVERN_ATHLETES ? Number(process.env.MALVERN_ATHLETES) : undefined;

  const errors = checkStationClashes(session, stations, rules.equipment, requestedAthletes);

  if (errors.length > 0) {
    console.error(`${stationsPath} failed the equipment-clash check:\n`);
    for (const e of errors) console.error(` - ${e}`);
    process.exit(1);
  }
  console.log(`${stationsPath} is clash-free.`);
}

main();
