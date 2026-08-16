/**
 * The athlete this app is primarily built for.
 *
 * IronLog is one person's training log that a few friends and family also use,
 * so a fixed screen for that athlete is a reasonable thing to have. It is keyed
 * on email rather than a Clerk user id: ids change if an identity is ever
 * recreated, whereas the email is what the standing brief in
 * .claude/skills/program-designer/SKILL.md §13 is written against.
 *
 * Overridable by env so the fixed route points somewhere sensible in another
 * deployment instead of at an address that doesn't exist there.
 */
export const PRIMARY_ATHLETE_EMAIL =
  process.env.PRIMARY_ATHLETE_EMAIL?.trim() || "hamish.ridland@icloud.com";

/** Case-insensitive match — Clerk preserves the case the user typed. */
export function isPrimaryAthlete(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === PRIMARY_ATHLETE_EMAIL.toLowerCase();
}
