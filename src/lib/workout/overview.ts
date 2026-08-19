/**
 * What's left in the workout.
 *
 * Mid-session the logger shows one section at a time, which is right for doing
 * the work and useless for answering "how much more is there?". The athlete had
 * to scroll the whole session to find out — and scrolling away mid-exercise is
 * exactly how you lose your place. This builds the answer as data so the screen
 * that shows it can be a layer over the workout rather than a trip through it.
 *
 * Warm-ups are excluded throughout: "three sets left" means three working sets.
 * Counting the ramp would overstate what's ahead, and the athlete doesn't think
 * of it as work remaining either.
 */

import type { Section } from "@/lib/workout/session-view";
import { isRoundsSection } from "@/lib/workout/progress";

export type SetLike = { done: boolean; warmup: boolean };

export type ExerciseProgress = {
  id: string;
  name: string;
  /** Working sets ticked, and how many there are. */
  done: number;
  total: number;
  complete: boolean;
};

export type SectionProgress = {
  key: string;
  label: string;
  type?: string;
  /** Rounds sections are done as a whole; everything else counts sets. */
  rounds: boolean;
  complete: boolean;
  done: number;
  total: number;
  exercises: ExerciseProgress[];
};

export type WorkoutOverview = {
  sections: SectionProgress[];
  /** Working sets across the whole session. */
  done: number;
  total: number;
  remaining: number;
  /** The section the athlete is most likely mid-way through: the first unfinished one. */
  currentSectionKey: string | null;
};

const working = (entries: SetLike[] | undefined) => (entries ?? []).filter((s) => !s.warmup);

/**
 * Progress across the session, section by section.
 *
 * A rounds section (AMRAP or interval) has no set list to count — it is done
 * when its timer finished or the athlete said so — so it contributes a single
 * unit of work rather than a set count. That keeps "2 of 14 sets" honest for
 * the straight-sets work instead of inventing numbers for a time cap.
 */
export function workoutOverview(
  sections: Section[],
  sets: Record<string, SetLike[]>,
  sectionDone: Record<string, boolean> = {},
): WorkoutOverview {
  const out: SectionProgress[] = sections.map((section) => {
    const rounds = isRoundsSection(section.type);

    const exercises: ExerciseProgress[] = section.exercises.map((ex) => {
      const w = working(sets[ex.id]);
      const done = w.filter((s) => s.done).length;
      return {
        id: ex.id,
        name: ex.name,
        done,
        total: w.length,
        complete: rounds ? !!sectionDone[section.key] : w.length > 0 && done === w.length,
      };
    });

    if (rounds) {
      const complete = !!sectionDone[section.key];
      return {
        key: section.key,
        label: section.label,
        type: section.type,
        rounds: true,
        complete,
        done: complete ? 1 : 0,
        total: 1,
        exercises,
      };
    }

    const done = exercises.reduce((a, e) => a + e.done, 0);
    const total = exercises.reduce((a, e) => a + e.total, 0);
    return {
      key: section.key,
      label: section.label,
      type: section.type,
      rounds: false,
      complete: total > 0 && done === total,
      done,
      total,
      exercises,
    };
  });

  // Rounds sections are one unit of work, not a set count — including their
  // 0-or-1 in the set totals would misreport how many sets are left.
  const counted = out.filter((s) => !s.rounds);
  const done = counted.reduce((a, s) => a + s.done, 0);
  const total = counted.reduce((a, s) => a + s.total, 0);

  return {
    sections: out,
    done,
    total,
    remaining: Math.max(0, total - done),
    currentSectionKey: out.find((s) => !s.complete)?.key ?? null,
  };
}

/** "3 of 12 sets" / "12 of 12 sets". */
export const describeSets = (done: number, total: number) =>
  `${done} of ${total} set${total === 1 ? "" : "s"}`;
