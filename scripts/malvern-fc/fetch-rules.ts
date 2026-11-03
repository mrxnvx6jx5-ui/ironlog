/**
 * Fetch the current Malvern FC generation rules into .malvern/rules.json —
 * the first step of every generation run. Uses the read-only bearer token
 * (checkRulesReadAuth, src/lib/admin/rules-read-auth.ts) since this runs
 * from a GitHub Actions runner with no Clerk session to present.
 *
 * Usage: npx tsx scripts/malvern-fc/fetch-rules.ts
 * Requires MALVERN_RULES_READ_TOKEN in the environment. Reads from
 * MALVERN_APP_URL if set, else the production deployment.
 */

import { mkdirSync, writeFileSync } from "fs";
import { malvernFcRulesConfigSchema } from "@/lib/malvern-fc-rules";

const APP_URL = process.env.MALVERN_APP_URL || "https://ironlog-rouge.vercel.app";
const TOKEN = process.env.MALVERN_RULES_READ_TOKEN;

async function main() {
  if (!TOKEN) {
    console.error("MALVERN_RULES_READ_TOKEN is not set.");
    process.exit(1);
  }

  const res = await fetch(`${APP_URL}/api/admin/malvern-fc/rules`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!res.ok) {
    console.error(`Failed to fetch rules: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const row = await res.json();

  // Re-validate on the way in, not just trust what the route already
  // validated on the way out — a stale deploy or a hand-edited row
  // shouldn't silently feed a malformed config into the prompt.
  const parsed = malvernFcRulesConfigSchema.safeParse(row.config);
  if (!parsed.success) {
    console.error("Fetched rules don't match the expected schema:", parsed.error.message);
    process.exit(1);
  }

  // `version` sits alongside the config fields rather than wrapping them —
  // every other script here reads `rules.session`/`rules.equipment`/etc.
  // directly, and the generate workflow's PR body wants the version too.
  mkdirSync(".malvern", { recursive: true });
  writeFileSync(".malvern/rules.json", JSON.stringify({ version: row.version, ...parsed.data }, null, 2));
  console.log(`Fetched rules version ${row.version} from ${APP_URL}.`);
}

main();
