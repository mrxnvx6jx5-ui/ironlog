// Pure helpers for workout-history analytics. No IO — unit tested.

export type HistorySet = {
  /** Absent for a synthetic set (e.g. built for the AI's strength summary,
   *  which has no need to identify an individual row). Always present on
   *  what GET /api/history returns. */
  id?: string;
  exerciseName: string;
  setNumber: number;
  reps: number;
  load: number;
  rpe: number | null;
  /** Same optionality as `id` — absent where a caller never needed it. */
  warmup?: boolean;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  /** Non-null once this set has been corrected — see docs/edit-history-weights.md. */
  originalLoad?: number | null;
  loadConfirmedAt?: string | null;
};

export type HistoryFeedback = {
  energyLevel: number;
  sleepQuality: number;
  soreness: number;
  motivation: number;
  perceivedDifficulty: number;
  notes: string | null;
} | null;

export type HistoryWorkout = {
  id: string;
  date: string; // ISO
  notes: string | null;
  sessionName: string | null;
  feedback: HistoryFeedback;
  sets: HistorySet[];
};

/** Epley estimated one-rep max from a single set. */
export function epley1RM(load: number, reps: number): number {
  if (load <= 0 || reps <= 0) return 0;
  return load * (1 + reps / 30);
}

/** Weight estimated to be liftable for `reps` given a 1RM (inverse Epley). */
export function estimateRepMax(oneRM: number, reps: number): number {
  if (oneRM <= 0 || reps <= 0) return 0;
  return oneRM / (1 + reps / 30);
}

/** Round to one decimal for display. */
export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export type ExercisePB = {
  name: string;
  totalSets: number;
  heaviestLoad: number;
  best1RM: number;
  best3RM: number;
  lastDate: string | null;
  lastHeaviest: number;
  /** Last session's heaviest set as a percentage of the all-time heaviest. */
  lastPercentOfPB: number;
};

type NamedSet = HistorySet & { date: string };

function collectByExercise(workouts: HistoryWorkout[]): Map<string, NamedSet[]> {
  const byName = new Map<string, NamedSet[]>();
  for (const w of workouts) {
    for (const s of w.sets) {
      if (!s.exerciseName || s.warmup) continue;
      const arr = byName.get(s.exerciseName) ?? [];
      arr.push({ ...s, date: w.date });
      byName.set(s.exerciseName, arr);
    }
  }
  return byName;
}

function pbFromSets(name: string, sets: NamedSet[]): ExercisePB {
  let heaviestLoad = 0;
  let best1RM = 0;
  let lastDate: string | null = null;
  for (const s of sets) {
    if (s.load > heaviestLoad) heaviestLoad = s.load;
    const e = epley1RM(s.load, s.reps);
    if (e > best1RM) best1RM = e;
    if (!lastDate || s.date > lastDate) lastDate = s.date;
  }
  // Heaviest set on the most recent day this exercise was trained.
  const lastHeaviest = lastDate
    ? Math.max(...sets.filter((s) => s.date === lastDate).map((s) => s.load), 0)
    : 0;
  return {
    name,
    totalSets: sets.length,
    heaviestLoad: round1(heaviestLoad),
    best1RM: round1(best1RM),
    best3RM: round1(estimateRepMax(best1RM, 3)),
    lastDate,
    lastHeaviest: round1(lastHeaviest),
    lastPercentOfPB: heaviestLoad > 0 ? Math.round((lastHeaviest / heaviestLoad) * 100) : 0,
  };
}

/** PB summary for every exercise (by name), sorted by heaviest load desc. */
export function aggregateExercisePBs(workouts: HistoryWorkout[]): ExercisePB[] {
  const byName = collectByExercise(workouts);
  return Array.from(byName.entries())
    .map(([name, sets]) => pbFromSets(name, sets))
    .sort((a, b) => b.heaviestLoad - a.heaviestLoad);
}

export type ExercisePoint = {
  date: string;
  heaviestLoad: number;
  best1RM: number;
  sets: HistorySet[];
};

/** Per-day timeline for one exercise (oldest → newest), for the detail view. */
export function exerciseTimeline(workouts: HistoryWorkout[], name: string): ExercisePoint[] {
  const byDate = new Map<string, HistorySet[]>();
  for (const w of workouts) {
    const matched = w.sets.filter((s) => s.exerciseName === name && !s.warmup);
    if (matched.length === 0) continue;
    const arr = byDate.get(w.date) ?? [];
    arr.push(...matched);
    byDate.set(w.date, arr);
  }
  return Array.from(byDate.entries())
    .map(([date, sets]) => ({
      date,
      heaviestLoad: round1(Math.max(...sets.map((s) => s.load), 0)),
      best1RM: round1(Math.max(...sets.map((s) => epley1RM(s.load, s.reps)), 0)),
      sets,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}
