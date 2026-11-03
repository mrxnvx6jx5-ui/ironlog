/**
 * Assemble the generation prompt — prompts/malvern-fc.template.md filled
 * in with the fetched rules, recent exercise history, and this week's
 * specifics — written to .malvern/prompt.md, which the generate workflow
 * passes as claude-code-action's `prompt` input.
 *
 * Usage: npx tsx scripts/malvern-fc/build-prompt.ts <date> <athletes> <focus...>
 * Reads .malvern/rules.json and .malvern/recent-exercises.json — run
 * fetch-rules.ts and history.ts first.
 */

import { readFileSync, writeFileSync } from "fs";

const [date, athletesRaw, ...focusParts] = process.argv.slice(2);
if (!date || !athletesRaw) {
  console.error("Usage: npx tsx scripts/malvern-fc/build-prompt.ts <date> <athletes> <focus...>");
  process.exit(1);
}
const focus = focusParts.join(" ").trim() || "(no particular focus given)";

/** Every `{{TOKEN}}` occurrence replaced — not just the first, a template could reasonably reference one twice. */
function fill(template: string, values: Record<string, string>): string {
  let out = template;
  for (const [key, value] of Object.entries(values)) {
    out = out.split(`{{${key}}}`).join(value);
  }
  return out;
}

function main() {
  const rules = JSON.parse(readFileSync(".malvern/rules.json", "utf-8"));
  const recentExercises = JSON.parse(readFileSync(".malvern/recent-exercises.json", "utf-8"));
  const template = readFileSync("prompts/malvern-fc.template.md", "utf-8");

  const filled = fill(template, {
    DATE: date,
    ATHLETES: athletesRaw,
    FOCUS: focus,
    SESSION_RULES: JSON.stringify(rules.session, null, 2),
    EQUIPMENT: JSON.stringify(rules.equipment, null, 2),
    ATHLETE_CONTEXT: rules.athleteContext,
    PROGRAMMING_PRINCIPLES: rules.programmingPrinciples,
    RECENT_EXERCISES: JSON.stringify(recentExercises, null, 2),
  });

  writeFileSync(".malvern/prompt.md", filled);
  console.log(`Prompt written to .malvern/prompt.md (${filled.length} characters).`);
}

main();
