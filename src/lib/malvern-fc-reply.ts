/**
 * Parsing the Monday-night issue reply — "3, lower body focus" becomes
 * athletes=3, focus="lower body focus". Pure, so scripts/malvern-fc/parse-reply.ts
 * (the CLI wrapper, which prints $GITHUB_OUTPUT lines) stays a thin shell
 * around this.
 */

export type ParsedReply =
  | { ok: true; athletes: number; focus: string }
  | { ok: false; reason: string };

/**
 * The first integer in the reply is the athlete count; everything after it,
 * with the usual punctuation/whitespace trimmed off the front, is the
 * focus. A reply with no integer at all can't be parsed — ask again rather
 * than guess a headcount.
 */
export function parseMalvernFcReply(
  body: string,
  range?: { athletesMin?: number; athletesMax?: number },
): ParsedReply {
  const match = body.match(/\d+/);
  if (!match || match.index === undefined) {
    return { ok: false, reason: 'Couldn\'t find an athlete count — reply with a number first, e.g. "3, lower body focus".' };
  }

  const athletes = Number(match[0]);
  const focus =
    body
      .slice(match.index + match[0].length)
      .replace(/^[\s,.:;-]+/, "")
      .trim() || "(no particular focus given)";

  if (range?.athletesMin !== undefined && athletes < range.athletesMin) {
    return { ok: false, reason: `${athletes} athletes is below the minimum of ${range.athletesMin}.` };
  }
  if (range?.athletesMax !== undefined && athletes > range.athletesMax) {
    return { ok: false, reason: `${athletes} athletes is above the maximum of ${range.athletesMax}.` };
  }

  return { ok: true, athletes, focus };
}
