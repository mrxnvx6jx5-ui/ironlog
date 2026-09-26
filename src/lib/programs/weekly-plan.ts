/**
 * The week-by-week load plan for one exercise.
 *
 * A program's sessions are a weekly template, so `Exercise.loadTarget` is a
 * single standing number — it cannot say "122.5kg in week 1, 127.5kg in week 2".
 * That schedule only exists in the progression plan, written per lift:
 *
 *   DEADLIFT (Lower B main, anchor est1RM 148.5kg): Wk1 3x5 @122.5kg (~82%);
 *   Wk2 3x5 @127.5kg; Wk3 4x4 @130kg; … Wk6 deload 2x4 @105kg (~70%).
 *
 * This pulls that out so the programming screen can show what is coming rather
 * than only what has been. Conservative throughout: an exercise it cannot
 * confidently find a heading for gets no plan, because showing an athlete the
 * wrong lift's numbers is worse than showing none.
 */

export type WeekPlanEntry = {
  week: number;
  /** Prescribed load in kg, where the plan names one. Null for bodyweight work. */
  load: number | null;
  /** The week's line for this lift, e.g. "3x5 @127.5kg". */
  note: string;
};

/**
 * Words that identify a movement, versus words that only describe the
 * implement or the setup. "Barbell Bench Press" and "Bench" are the same lift;
 * "Barbell Bench Press" and "Barbell Hip Thrust" are not, and matching on
 * "barbell" would conflate them.
 */
const GENERIC = new Set([
  "barbell", "dumbbell", "machine", "cable", "smith", "band", "resistance",
  "kettlebell", "bodyweight", "seated", "standing", "lying", "bent", "over",
  "single", "arm", "neutral", "close", "wide", "grip", "incline", "decline",
  "flat", "front", "high", "low", "the", "a", "with", "and",
  "paused", "tempo", "assisted", "chest", "supported",
  // Deliberately NOT "back" or "conventional": each names a specific variant
  // of its lift, not the setup — a "BACK SQUAT" heading with "back" filtered
  // reduces to plain "squat", and a "CONVENTIONAL DEADLIFT" heading with
  // "conventional" filtered reduces to plain "deadlift". Either then matches
  // ANY exercise sharing that one bare word ("Bulgarian Split Squat" against
  // the former, "Romanian Deadlift" against the latter). "front"/"high"/"low"
  // stay generic because no current heading depends on them to stay distinct.
]);

function significantTokens(name: string): string[] {
  return String(name ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !GENERIC.has(w));
}

/** A heading in the plan and the span of text belonging to it. */
type Section = { heading: string; body: string };

/**
 * Split the plan into per-lift sections.
 *
 * A section starts at a heading followed by week markers — that is the shape
 * the coach writes, and requiring the markers stops prose like "Weekly volume
 * never rises >20%" from being read as a lift.
 *
 * The colon isn't always immediately followed by "Wk1" — the coach sometimes
 * drops a short lead-in first ("BENCH PRESS (...): rung = 5 reps @80kg. Wk1
 * 3x5 @77.5kg..."). So the lookahead scans past a short aside rather than
 * requiring the marker right after the colon, but it anchors specifically to
 * week ONE: every lift's plan runs the full block from week 1 (see
 * methodology.ts's PROGRESSIVE OVERLOAD instruction), so that's the one
 * marker guaranteed to open a real heading. Without that anchor, a wider scan
 * would just as happily walk through "Accessories: hold load, add 1
 * rep/week..., back off wk5-6" and call "Accessories" a heading too, because
 * the aside itself contains a later week marker.
 */
export function planSections(progression: string): Section[] {
  const text = String(progression ?? "");
  // A colon, then any run of non-colon text, ending where week 1 begins. The
  // heading itself runs back to the previous sentence break. Barring colons
  // from the run keeps this pinned to the nearest one — "Foo: Bar: Wk1" reads
  // "Bar" as the heading, not "Foo: Bar".
  const headingEnd = /:(?:(?!:)[\s\S])*?(?=\b(?:wk|week)\s*\.?\s*1\b)/gi;
  const marks: Array<{ colonAt: number }> = [];
  for (let m = headingEnd.exec(text); m !== null; m = headingEnd.exec(text)) {
    marks.push({ colonAt: m.index });
  }
  if (marks.length === 0) return [];

  return marks.map((mark, i) => {
    const prevEnd = i === 0 ? 0 : marks[i - 1].colonAt;
    // Drop the "(…)" qualifier BEFORE looking for the sentence break. It is
    // full of decimals — "(Lower B main, anchor est1RM 148.5kg)" — and the dot
    // in 148.5 otherwise reads as the end of the previous sentence, leaving a
    // heading of "5kg)".
    const before = text.slice(prevEnd, mark.colonAt).replace(/\([^)]*\)?/g, " ");
    const start = Math.max(before.lastIndexOf("."), before.lastIndexOf(";"), before.lastIndexOf("|"));
    const heading = before.slice(start + 1).trim();
    const bodyEnd = i + 1 < marks.length ? marks[i + 1].colonAt : text.length;
    return { heading, body: text.slice(mark.colonAt + 1, bodyEnd) };
  });
}

/**
 * Score how well a section heading names this exercise.
 *
 * Every word of the heading must appear in the exercise name — a partial
 * overlap is not a match. Without this, "Bulgarian Split Squat" scores a hit
 * against a "BACK SQUAT" heading on the shared word "squat" alone, and ends up
 * shown that lift's numbers; the same happens between any two "... Press"
 * variants. Requiring full coverage still lets a heading match an exercise
 * name that carries extra qualifier words ("Barbell Bench Press" against
 * "BENCH PRESS"), since those extra words simply don't count against it.
 */
function score(exerciseTokens: string[], heading: string): number {
  const headingTokens = significantTokens(heading);
  if (headingTokens.length === 0) return 0;
  return headingTokens.every((h) => exerciseTokens.includes(h)) ? headingTokens.length : 0;
}

/** Pull "@122.5kg" out of a week's text. */
function loadFrom(text: string): number | null {
  const m = text.match(/@\s*(\d+(?:\.\d+)?)\s*kg/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The week-by-week plan for one exercise, or an empty list when the plan
 * doesn't name it.
 */
export function weeklyPlanFor(
  exerciseName: string,
  progression: string | null | undefined,
): WeekPlanEntry[] {
  const tokens = significantTokens(exerciseName);
  if (tokens.length === 0) return [];

  const sections = planSections(String(progression ?? ""));
  if (sections.length === 0) return [];

  // Best-matching heading wins, and a section that shares no distinctive word
  // with the exercise is not a match at all.
  let best: Section | null = null;
  let bestScore = 0;
  for (const section of sections) {
    const s = score(tokens, section.heading);
    if (s > bestScore) {
      bestScore = s;
      best = section;
    }
  }
  if (!best || bestScore === 0) return [];

  const marker = /\b(?:wk|week)\s*\.?\s*(\d{1,2})\b/gi;
  const hits: Array<{ week: number; at: number; end: number }> = [];
  for (let m = marker.exec(best.body); m !== null; m = marker.exec(best.body)) {
    hits.push({ week: Number(m[1]), at: m.index, end: m.index + m[0].length });
  }

  const byWeek = new Map<number, WeekPlanEntry>();
  hits.forEach((hit, i) => {
    const end = i + 1 < hits.length ? hits[i + 1].at : best!.body.length;
    const note = best!.body
      .slice(hit.end, end)
      .replace(/^[\s:;,\-–—]+/, "")
      // A section's body runs to the NEXT heading's own colon (see
      // planSections), which includes that heading's full text — so every
      // lift's last week, except the block's final one, ends with the next
      // lift's name bleeding in ("...DELOAD 2x5 @62.5kg. CONVENTIONAL
      // DEADLIFT (Lower B, best 105kg..."). Real week text is written in
      // sentence case; a heading is the one thing in this string that reads
      // as consecutive ALL-CAPS words immediately followed by "(" — so that
      // shape is where the bleed starts, and everything from there is
      // dropped rather than shown as if it were this week's own prescription.
      .replace(/\s+[A-Z][A-Z0-9/'-]*(?:\s+[A-Z][A-Z0-9/'-]*){0,4}\s*\([\s\S]*$/, "")
      .replace(/[\s;.,]+$/, "")
      .replace(/\s+/g, " ")
      .trim();
    // First mention wins, matching how the focus parser merges repeats.
    if (!byWeek.has(hit.week)) {
      byWeek.set(hit.week, { week: hit.week, load: loadFrom(note), note });
    }
  });

  return Array.from(byWeek.values()).sort((a, b) => a.week - b.week);
}

/** Only the weeks still ahead, for the "what's coming" panel. */
export function upcomingWeeks(plan: WeekPlanEntry[], currentWeek: number | null): WeekPlanEntry[] {
  if (currentWeek === null) return plan;
  return plan.filter((w) => w.week >= currentWeek);
}
