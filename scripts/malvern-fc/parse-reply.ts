/**
 * CLI wrapper around parseMalvernFcReply (src/lib/malvern-fc-reply.ts —
 * the actual parsing lives there and is unit-tested there).
 *
 * Usage: npx tsx scripts/malvern-fc/parse-reply.ts "<comment body>"
 * On success, prints ATHLETES=<n> and FOCUS=<text> lines (redirect to
 * $GITHUB_OUTPUT from the workflow). On failure, prints the reason to
 * stderr and exits non-zero — the generate workflow comments that reason
 * on the issue.
 * Reads .malvern/rules.json for the athlete-count range if present
 * (fetch-rules.ts first); runs without the range check if it isn't there.
 */

import { existsSync, readFileSync } from "fs";
import { parseMalvernFcReply } from "@/lib/malvern-fc-reply";

const body = process.argv[2];
if (body === undefined) {
  console.error('Usage: npx tsx scripts/malvern-fc/parse-reply.ts "<comment body>"');
  process.exit(1);
}

function main() {
  const range = existsSync(".malvern/rules.json")
    ? JSON.parse(readFileSync(".malvern/rules.json", "utf-8")).session
    : undefined;

  const result = parseMalvernFcReply(body, range);
  if (!result.ok) {
    console.error(result.reason);
    process.exit(1);
  }

  console.log(`ATHLETES=${result.athletes}`);
  console.log(`FOCUS=${result.focus}`);
}

main();
