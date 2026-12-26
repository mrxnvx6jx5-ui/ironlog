/**
 * History weights Step 3 (docs/edit-history-weights.md): invented data for
 * the /dev/edit-history-preview and /dev/edit-history-list-preview pages,
 * matching what GET /api/history returns.
 */

export type DevSet = {
  id: string;
  setNumber: number;
  reps: number;
  load: number;
  rpe: number | null;
  warmup: boolean;
  durationSeconds: number | null;
  distanceMeters: number | null;
  originalLoad: number | null;
  loadConfirmedAt: string | null;
  exerciseName: string;
};

export type DevWorkout = {
  id: string;
  date: string;
  notes: string | null;
  sessionName: string | null;
  feedback: null;
  sets: DevSet[];
};

const set = (over: Partial<DevSet> & { id: string; exerciseName: string }): DevSet => ({
  setNumber: 1,
  reps: 8,
  load: 20,
  rpe: null,
  warmup: false,
  durationSeconds: null,
  distanceMeters: null,
  originalLoad: null,
  loadConfirmedAt: null,
  ...over,
});

const DATES = Array.from({ length: 11 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`);

/**
 * "Dumbbell Lunges": 11 sessions at 20 kg, except the 6th, logged with an
 * extra digit (200) across both of its sets — flagged by Rule A, and each
 * eligible to "also change" the other via the batch-correct offer.
 */
const DUMBBELL_LUNGES: DevWorkout[] = DATES.map((date, i) => ({
  id: `w-lunge-${i}`,
  date,
  notes: null,
  sessionName: "Lower Body",
  feedback: null,
  sets:
    i === 5
      ? [
          set({ id: "s-lunge-bad-1", exerciseName: "Dumbbell Lunges", setNumber: 1, load: 200 }),
          set({ id: "s-lunge-bad-2", exerciseName: "Dumbbell Lunges", setNumber: 2, load: 200 }),
        ]
      : [set({ id: `s-lunge-${i}`, exerciseName: "Dumbbell Lunges", load: 20 })],
}));

/**
 * "Barbell Hip Thrust": same shape, but the 6th session's mistake was
 * already corrected (originalLoad set) — not flagged any more, shown as
 * "Edited", and restorable.
 */
const HIP_THRUST: DevWorkout[] = DATES.map((date, i) => ({
  id: `w-thrust-${i}`,
  date,
  notes: null,
  sessionName: "Lower Body",
  feedback: null,
  sets: [
    set({
      id: `s-thrust-${i}`,
      exerciseName: "Barbell Hip Thrust",
      load: i === 5 ? 60 : 60,
      reps: 10,
      ...(i === 5 ? { originalLoad: 600 } : {}),
    }),
  ],
}));

/**
 * "Leg Press": same shape, but the 6th session's mistake was confirmed as
 * correct by the athlete (loadConfirmedAt set) — not flagged, no "Edited"
 * tag (it was never corrected), and no "This weight is right" button when
 * reopened (it's not flagged any more either).
 */
const LEG_PRESS: DevWorkout[] = DATES.map((date, i) => ({
  id: `w-press-${i}`,
  date,
  notes: null,
  sessionName: "Lower Body",
  feedback: null,
  sets: [
    set({
      id: `s-press-${i}`,
      exerciseName: "Leg Press",
      load: i === 5 ? 300 : 100,
      reps: 10,
      ...(i === 5 ? { loadConfirmedAt: "2026-11-07T09:00:00.000Z" } : {}),
    }),
  ],
}));

export const EDIT_HISTORY_WORKOUTS: DevWorkout[] = [...DUMBBELL_LUNGES, ...HIP_THRUST, ...LEG_PRESS];

/** The flagged set's id in DUMBBELL_LUNGES, for the preview's default deep link. */
export const FLAGGED_SET_ID = "s-lunge-bad-1";
export const FLAGGED_EXERCISE_NAME = "Dumbbell Lunges";
export const CORRECTED_EXERCISE_NAME = "Barbell Hip Thrust";
export const CONFIRMED_EXERCISE_NAME = "Leg Press";
