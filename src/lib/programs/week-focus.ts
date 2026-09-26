/**
 * What this week of a block is *for*.
 *
 * A block isn't four identical weeks — it accumulates volume, raises intensity,
 * then backs off. That intent is already written into the program's progression
 * plan ("Wk1 3x8 @RPE7 … Wk4 deload -40% volume"), but it sits buried in the
 * description where nobody reads it mid-session. This pulls it out so the
 * calendar and today screen can say "Week 4 · Deload" at a glance.
 *
 * Derived at read time rather than stored. The progression text is written once
 * when a program is accepted and never edited, so a parse is always current —
 * and, more usefully, every program already running picks this up without a
 * backfill or a schema change.
 *
 * Deliberately conservative: a week it cannot classify gets no label rather
 * than a guessed one. Telling an athlete to deload on a week that isn't a
 * deload is worse than telling them nothing.
 */

export type FocusLabel =
  | "Deload"
  | "Peak"
  | "Intensification"
  | "Accumulation"
  | "Technique"
  | "Progression";

export type WeekFocus = {
  week: number;
  label: FocusLabel;
  /** The progression line this came from, trimmed for display. */
  detail: string;
};

/**
 * Keyword → label, in priority order.
 *
 * Order matters: a week described as "peak week — increase load ~5-10%"
 * contains both peak and load-increase language, and "peak" is the more useful
 * thing to tell someone. Deload outranks everything because getting that one
 * wrong has an actual training cost.
 */
const RULES: Array<{ label: FocusLabel; pattern: RegExp }> = [
  { label: "Deload", pattern: /\bde-?load|back-?off|recovery week|unload\b/i },
  { label: "Peak", pattern: /\bpeak|test(ing)?\b|1rm|max(imal)? attempt|pr attempt\b/i },
  // Accumulation before Intensification: most weeks nudge load, so adding a set
  // is the more distinctive change when a week does both.
  { label: "Accumulation", pattern: /\baccumulat|add (a |1 )?set|\+\s*1 set|more volume|volume bump|density\b/i },
  {
    label: "Intensification",
    // "+2.5-5% load", "a small load increase", "increase load", "heavier".
    // Matching a bare "+N%" is not enough: ranges like "+2.5-5%" put a hyphen
    // where the percent sign was expected.
    pattern: /\bintensif|heavier|top load|intensity\b|%\s*load|load\s*increase|increase\s*load|\bload\s*\+/i,
  },
  // Last of the descriptive labels. "technique" turns up incidentally in
  // qualifiers — "where technique is solid", "maintain motor learning" — and
  // reading those as a technique week would mislabel a week whose actual
  // instruction is to add a set or load.
  { label: "Technique", pattern: /\btechnique|groove|baseline|learn|motor (learning|pattern)\b/i },
];

/** Classify one week's text. Falls back to a neutral label, never to silence. */
export function classifyWeek(text: string): FocusLabel {
  for (const rule of RULES) {
    if (rule.pattern.test(text)) return rule.label;
  }
  return "Progression";
}

/**
 * Split a progression plan into per-week entries.
 *
 * Handles the shapes the coach actually writes: "Wk1:", "Wk 1", "Week 3 -",
 * "Wk4 (deload):". A plan that never names a week yields nothing rather than
 * pretending the whole text describes week one.
 */
export function parseWeekFocus(progression: string | null | undefined): WeekFocus[] {
  const text = String(progression ?? "").trim();
  if (!text) return [];

  // Every "week N" marker and where it starts.
  const marker = /\b(?:wk|week)\s*\.?\s*(\d{1,2})\b/gi;
  const hits: Array<{ week: number; at: number; end: number }> = [];
  for (let m = marker.exec(text); m !== null; m = marker.exec(text)) {
    hits.push({ week: Number(m[1]), at: m.index, end: m.index + m[0].length });
  }
  if (hits.length === 0) return [];

  // A week can be mentioned more than once (per-lift plans repeat "Wk1" for
  // each lift). Keep the first mention's slice and merge later ones into it, so
  // a deload noted only under the second lift still registers.
  const byWeek = new Map<number, string[]>();
  hits.forEach((hit, i) => {
    const sliceEnd = i + 1 < hits.length ? hits[i + 1].at : text.length;
    const body = text.slice(hit.end, sliceEnd).replace(/^[\s:;,\-–—]+/, "").trim();
    const existing = byWeek.get(hit.week);
    if (existing) existing.push(body);
    else byWeek.set(hit.week, [body]);
  });

  return Array.from(byWeek.entries())
    .map(([week, parts]) => {
      const joined = parts.join(" ").trim();
      return {
        week,
        // Classified on the full text for the week, including the marker itself
        // so "Wk4 (deload)" is caught by the parenthetical.
        label: classifyWeek(joined),
        detail: tidy(parts[0]),
      };
    })
    .sort((a, b) => a.week - b.week);
}

/** First sentence or so — enough to explain the label without a wall of text. */
function tidy(body: string): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= 140) return flat;
  const cut = flat.slice(0, 140);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf(", "));
  return `${(lastStop > 60 ? cut.slice(0, lastStop) : cut).trim()}…`;
}

/**
 * Which week of the block a date falls in, 1-based.
 *
 * Counted in whole 7-day steps from the block's first scheduled day, so a
 * Monday-start block puts Mon–Sun in the same week regardless of which day the
 * athlete opens the app. Returns null when the date precedes the block.
 */
export function weekNumberFor(dateKey: string, blockStartKey: string): number | null {
  const date = Date.parse(`${String(dateKey).slice(0, 10)}T00:00:00Z`);
  const start = Date.parse(`${String(blockStartKey).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date) || Number.isNaN(start)) return null;
  const days = Math.floor((date - start) / 86_400_000);
  if (days < 0) return null;
  return Math.floor(days / 7) + 1;
}

/** The focus for a given date, or null when the plan doesn't cover that week. */
export function focusForDate(
  dateKey: string,
  blockStartKey: string,
  weeks: WeekFocus[],
): (WeekFocus & { totalWeeks: number }) | null {
  const week = weekNumberFor(dateKey, blockStartKey);
  if (week === null || weeks.length === 0) return null;
  const match = weeks.find((w) => w.week === week);
  if (!match) return null;
  return { ...match, totalWeeks: Math.max(...weeks.map((w) => w.week)) };
}

/** Pull the progression plan out of a program description. */
export function progressionFromDescription(description: string | null | undefined): string {
  const text = String(description ?? "");
  // Accepted programs store it as "<description>\n\nProgression:\n<plan>" — a
  // heading on its own line, not just the word anywhere in the prose. That
  // distinction matters: the description's own preamble routinely uses
  // "progression" in a sentence ("load progression is roughly halved for
  // this age band"), and an unanchored match locks onto that first instead
  // of the real heading — pulling in the whole rest of the description as
  // the "plan" and losing everything the real heading actually introduces.
  // Requiring a line break on both sides is what makes this the heading and
  // not a word said in passing.
  const marked = text.match(/\n\s*progression\s*:\s*\n([\s\S]*)$/i);
  return (marked ? marked[1] : text).trim();
}

/**
 * The one focus worth showing for a period of the calendar.
 *
 * A block's weeks are counted from its first scheduled day, which is rarely a
 * Monday — so a Mon–Sun calendar view routinely straddles two program weeks.
 * Labelling every week present meant an athlete looking at this week also saw
 * next week's label, and "Deload" sitting on screen during an accumulation week
 * is worse than no label: it is a training instruction for the wrong week.
 *
 * The week shown is the one most of the period's sessions belong to. Counting
 * rather than taking the first session matters when a calendar week opens with
 * the tail of the previous program week — one straggler on Monday should not
 * relabel a period that is otherwise the new week.
 *
 * Still one chip per program: two blocks running at once each keep their own
 * week count, and collapsing them would produce a number true of neither.
 */
export function activeWeekFocus<T extends { programName: string | null; week: number | null; focus: string | null }>(
  rows: T[],
): T[] {
  const byProgram = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.focus || row.week === null) continue;
    const key = row.programName ?? "";
    const group = byProgram.get(key) ?? [];
    group.push(row);
    byProgram.set(key, group);
  }

  const out: T[] = [];
  for (const group of byProgram.values()) {
    const counts = new Map<number, number>();
    for (const row of group) counts.set(row.week!, (counts.get(row.week!) ?? 0) + 1);

    let best: number | null = null;
    for (const [week, count] of counts) {
      const bestCount = best === null ? -1 : counts.get(best)!;
      // Ties go to the earlier week: the period is still in it.
      if (count > bestCount || (count === bestCount && week < best!)) best = week;
    }
    const chip = group.find((row) => row.week === best);
    if (chip) out.push(chip);
  }

  return out.sort((a, b) => (a.programName ?? "").localeCompare(b.programName ?? ""));
}

/** The labels the generator may declare. Kept in step with FocusLabel. */
export const FOCUS_LABELS: FocusLabel[] = [
  "Technique", "Accumulation", "Intensification", "Peak", "Deload", "Progression",
];

function isFocusLabel(v: unknown): v is FocusLabel {
  return typeof v === "string" && (FOCUS_LABELS as string[]).includes(v);
}

/**
 * Read a generator-declared week focus.
 *
 * The column is JSON, so it is whatever was written into it — validated here
 * rather than trusted. An entry that isn't a positive week with a known label
 * is dropped; if nothing survives, the caller falls back to parsing.
 */
export function parseStoredWeekFocus(stored: unknown): WeekFocus[] {
  if (!Array.isArray(stored)) return [];
  const out: WeekFocus[] = [];
  for (const raw of stored) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const week = Number(row.week);
    if (!Number.isInteger(week) || week < 1 || week > 52) continue;
    if (!isFocusLabel(row.focus)) continue;
    out.push({
      week,
      label: row.focus,
      detail: typeof row.detail === "string" ? tidy(row.detail) : "",
    });
  }
  // Later duplicates lose to the first, matching the parser's behaviour.
  const seen = new Set<number>();
  return out.filter((w) => (seen.has(w.week) ? false : (seen.add(w.week), true)))
    .sort((a, b) => a.week - b.week);
}

/**
 * The week plan for a program: what the generator declared, or failing that
 * what its progression text says.
 *
 * Declared always wins. It is the generator stating intent rather than us
 * inferring it from prose, so it is right even when the prose is phrased in a
 * way the parser doesn't recognise.
 */
export function weeksForProgram(
  storedWeekFocus: unknown,
  description: string | null | undefined,
): WeekFocus[] {
  const declared = parseStoredWeekFocus(storedWeekFocus);
  if (declared.length > 0) return declared;
  return parseWeekFocus(progressionFromDescription(description));
}
