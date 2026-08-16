/**
 * The age bands the coaching methodology turns its dials on.
 *
 * Mirrors the AGE-SPECIFIC PROGRAMMING section of the prompt. Kept here rather
 * than in a route so it can be tested, and so the admin screens and any future
 * caller agree on where the boundaries fall — an athlete one year either side
 * of 50 gets a materially different block.
 */

/** Band label, matching the prompt's table. */
export function ageBand(age: number | null | undefined): string {
  if (age === null || age === undefined || !Number.isFinite(age)) return "not stated";
  if (age < 18) return "under 18";
  if (age < 35) return "18–34";
  if (age < 50) return "35–49";
  if (age < 65) return "50–64";
  return "65+";
}

/** What the band implies for how often the block deloads. */
export function deloadCadence(age: number | null | undefined): string {
  if (age === null || age === undefined || !Number.isFinite(age)) return "general adult";
  if (age < 18) return "submaximal only";
  if (age < 35) return "every 4–6 weeks";
  if (age < 50) return "every 4–5 weeks";
  if (age < 65) return "every 3–4 weeks";
  return "no maximal testing";
}
