// Turns a session's sections + exercises into a compact plain-text summary,
// used for calendar-event descriptions (see /api/schedule/[id]/ics). Pure — no
// IO — so it's unit tested. Shapes mirror the DB rows returned by Supabase.

export type SummaryExercise = {
  name: string;
  sectionId: string | null;
  order?: number | null;
  sets: number;
  reps: string;
  loadTarget: number | null;
  supersetGroup?: string | null;
};

export type SummarySection = {
  id: string;
  name: string;
  type: string; // reps | superset | amrap | interval
  timeCapSeconds?: number | null;
  workSeconds?: number | null;
  restSeconds?: number | null;
  setsPerRound?: number | null;
  roundRestSeconds?: number | null;
  rounds?: number | null;
  order: number;
};

/** Seconds → "m:ss" (e.g. 600 → "10:00"). */
function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** A parenthetical describing a section's timing, or "" for plain rep sections. */
function sectionSuffix(s: SummarySection): string {
  switch (s.type) {
    case "amrap":
      return s.timeCapSeconds ? ` (AMRAP ${fmtDuration(s.timeCapSeconds)})` : " (AMRAP)";
    case "interval": {
      const parts: string[] = [];
      if (s.workSeconds) parts.push(`${s.workSeconds}s work`);
      if (s.restSeconds) parts.push(`${s.restSeconds}s rest`);
      if (s.rounds) parts.push(`${s.rounds} rounds`);
      return parts.length ? ` (Interval — ${parts.join(" / ")})` : " (Interval)";
    }
    case "superset":
      return " (Superset)";
    default:
      return "";
  }
}

/** One exercise line, e.g. "• Bench Press — 4×5 @ 80kg". */
function exerciseLine(ex: SummaryExercise): string {
  const scheme = `${ex.sets}×${ex.reps}`;
  const load = ex.loadTarget != null ? ` @ ${ex.loadTarget}kg` : "";
  return `• ${ex.name} — ${scheme}${load}`;
}

/**
 * Build a human-readable summary of a session. Exercises are grouped under their
 * section (ordered by `order`); any without a matching section fall into a
 * trailing "Exercises" group. Returns "" when there's nothing to show.
 */
export function buildWorkoutSummary(
  sections: SummarySection[],
  exercises: SummaryExercise[],
): string {
  const byOrder = (a: { order?: number | null }, b: { order?: number | null }) =>
    (a.order ?? 0) - (b.order ?? 0);

  const grouped = new Map<string, SummaryExercise[]>();
  const orphans: SummaryExercise[] = [];
  const knownIds = new Set(sections.map((s) => s.id));
  for (const ex of exercises) {
    if (ex.sectionId && knownIds.has(ex.sectionId)) {
      const arr = grouped.get(ex.sectionId) ?? [];
      arr.push(ex);
      grouped.set(ex.sectionId, arr);
    } else {
      orphans.push(ex);
    }
  }

  const blocks: string[] = [];
  for (const section of [...sections].sort(byOrder)) {
    const exs = (grouped.get(section.id) ?? []).sort(byOrder);
    if (exs.length === 0) continue;
    const lines = [`${section.name}${sectionSuffix(section)}`, ...exs.map(exerciseLine)];
    blocks.push(lines.join("\n"));
  }

  if (orphans.length) {
    const lines = [
      sections.length ? "Exercises" : null,
      ...orphans.sort(byOrder).map(exerciseLine),
    ].filter(Boolean) as string[];
    blocks.push(lines.join("\n"));
  }

  return blocks.join("\n\n");
}
