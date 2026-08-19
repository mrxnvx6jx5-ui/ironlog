import { describe, expect, it } from "vitest";
import {
  checkpointSignature,
  completedExerciseIds,
  completedSectionKeys,
  describeProgress,
  hasLoggedWork,
  isEmptySignature,
  isExerciseComplete,
  PROGRESS_VERSION,
  restoreSnapshot,
  type ProgressSets,
  type ProgressSnapshot,
} from "@/lib/workout/progress";
import type { Exercise, Section } from "@/lib/workout/session-view";

/**
 * The rules behind crash-safe logging. What's being pinned down here is when a
 * checkpoint is due (completions, not keystrokes) and what survives a session
 * whose template changed underneath a saved draft.
 */

const set = (over: Partial<{ reps: string; load: string; done: boolean; warmup: boolean }> = {}) => ({
  reps: "8", load: "60", done: false, warmup: false, ...over,
});

function ex(id: string): Exercise {
  return {
    id, name: id, role: null, sectionId: null, sets: 3, warmupSets: 0, reps: "8",
    loadTarget: null, restSeconds: null, supersetGroup: null, library: null,
  };
}

const section = (key: string, ids: string[], type?: string): Section => ({
  key, label: key, type, exercises: ids.map(ex),
});

const snapshot = (over: Partial<ProgressSnapshot> = {}): ProgressSnapshot => ({
  version: PROGRESS_VERSION,
  sets: {},
  roundsBySection: {},
  roundEx: {},
  sectionDone: {},
  addedIds: [],
  supersetGroups: {},
  ...over,
});

describe("isExerciseComplete", () => {
  it("is complete only when every working set is ticked", () => {
    const sets: ProgressSets = { a: [set({ done: true }), set({ done: false })] };
    expect(isExerciseComplete(sets, "a")).toBe(false);
    expect(isExerciseComplete({ a: [set({ done: true }), set({ done: true })] }, "a")).toBe(true);
  });

  it("ignores warm-ups — a rehearsal set isn't the work", () => {
    const sets: ProgressSets = { a: [set({ warmup: true, done: false }), set({ done: true })] };
    expect(isExerciseComplete(sets, "a")).toBe(true);
  });

  it("is not complete with no working sets at all", () => {
    expect(isExerciseComplete({ a: [set({ warmup: true, done: true })] }, "a")).toBe(false);
    expect(isExerciseComplete({}, "a")).toBe(false);
  });
});

describe("completedExerciseIds", () => {
  it("lists finished exercises in a stable order", () => {
    const sets: ProgressSets = {
      squat: [set({ done: true })],
      bench: [set({ done: true })],
      row: [set({ done: false })],
    };
    expect(completedExerciseIds(sets)).toEqual(["bench", "squat"]);
  });
});

describe("completedSectionKeys", () => {
  const sets: ProgressSets = { a: [set({ done: true })], b: [set({ done: false })] };

  it("counts a straight-sets section complete once all its exercises are", () => {
    expect(completedSectionKeys([section("main", ["a", "b"])], sets, {})).toEqual([]);
    expect(completedSectionKeys([section("main", ["a"])], sets, {})).toEqual(["main"]);
  });

  it("takes a rounds section from its own done flag, not its sets", () => {
    const amrap = section("finisher", ["b"], "amrap");
    expect(completedSectionKeys([amrap], sets, {})).toEqual([]);
    expect(completedSectionKeys([amrap], sets, { finisher: true })).toEqual(["finisher"]);
  });

  it("never counts an empty section as complete", () => {
    expect(completedSectionKeys([section("empty", [])], sets, {})).toEqual([]);
  });
});

describe("checkpointSignature", () => {
  const sections = [section("main", ["a", "b"])];

  it("is empty before anything is completed", () => {
    const sig = checkpointSignature(sections, { a: [set()], b: [set()] }, {}, {});
    expect(isEmptySignature(sig)).toBe(true);
  });

  it("does not change when an un-ticked set is edited — no save for a keystroke", () => {
    const before = checkpointSignature(sections, { a: [set({ done: true })], b: [set()] }, {}, {});
    const after = checkpointSignature(sections, { a: [set({ done: true })], b: [set({ reps: "12", load: "80" })] }, {}, {});
    expect(after).toBe(before);
  });

  it("changes when an exercise is completed", () => {
    const before = checkpointSignature(sections, { a: [set()], b: [set()] }, {}, {});
    const after = checkpointSignature(sections, { a: [set({ done: true })], b: [set()] }, {}, {});
    expect(after).not.toBe(before);
  });

  it("changes when the last exercise completes the section", () => {
    const oneDone = checkpointSignature(sections, { a: [set({ done: true })], b: [set()] }, {}, {});
    const allDone = checkpointSignature(sections, { a: [set({ done: true })], b: [set({ done: true })] }, {}, {});
    expect(allDone).not.toBe(oneDone);
  });

  it("changes when a rounds section is marked complete", () => {
    const amrap = [section("finisher", ["a"], "amrap")];
    const before = checkpointSignature(amrap, {}, {}, {});
    const after = checkpointSignature(amrap, {}, { finisher: true }, {});
    expect(after).not.toBe(before);
  });

  it("changes when an AMRAP round is banked", () => {
    const amrap = [section("finisher", ["a"], "amrap")];
    const before = checkpointSignature(amrap, {}, {}, { finisher: 2 });
    const after = checkpointSignature(amrap, {}, {}, { finisher: 3 });
    expect(after).not.toBe(before);
  });

  it("changes when a set is un-ticked, so undoing is checkpointed too", () => {
    const done = checkpointSignature(sections, { a: [set({ done: true })], b: [set()] }, {}, {});
    const undone = checkpointSignature(sections, { a: [set({ done: false })], b: [set()] }, {}, {});
    expect(undone).not.toBe(done);
  });
});

describe("hasLoggedWork", () => {
  it("is false for a draft that only holds prefilled, untouched sets", () => {
    expect(hasLoggedWork(snapshot({ sets: { a: [set(), set()] } }))).toBe(false);
    expect(hasLoggedWork(null)).toBe(false);
  });

  it("ignores a ticked warm-up — that alone isn't worth resuming", () => {
    expect(hasLoggedWork(snapshot({ sets: { a: [set({ warmup: true, done: true })] } }))).toBe(false);
  });

  it("is true once a working set, a section or a round is banked", () => {
    expect(hasLoggedWork(snapshot({ sets: { a: [set({ done: true })] } }))).toBe(true);
    expect(hasLoggedWork(snapshot({ sectionDone: { finisher: true } }))).toBe(true);
    expect(hasLoggedWork(snapshot({ roundsBySection: { finisher: 1 } }))).toBe(true);
  });
});

describe("describeProgress", () => {
  it("counts logged working sets and completed exercises", () => {
    const s = snapshot({
      sets: {
        a: [set({ warmup: true, done: true }), set({ done: true }), set({ done: true })],
        b: [set({ done: true }), set({ done: false })],
      },
    });
    expect(describeProgress(s)).toEqual({ sets: 3, exercises: 1 });
  });
});

describe("restoreSnapshot", () => {
  const fresh: ProgressSets = { a: [set()], b: [set()] };

  it("restores the draft's sets over the fresh prefill", () => {
    const r = restoreSnapshot(snapshot({ sets: { a: [set({ done: true, load: "100" })] } }), fresh);
    expect(r.restored).toBe(true);
    expect(r.sets.a).toEqual([set({ done: true, load: "100" })]);
    expect(r.sets.b).toEqual(fresh.b); // untouched by the draft
  });

  it("keeps an exercise the draft has never seen rather than dropping it", () => {
    const r = restoreSnapshot(snapshot({ sets: { a: [set({ done: true })] } }), { ...fresh, c: [set()] });
    expect(Object.keys(r.sets).sort()).toEqual(["a", "b", "c"]);
  });

  it("drops references to exercises no longer in the session", () => {
    const r = restoreSnapshot(
      snapshot({
        sets: { gone: [set({ done: true })] },
        roundEx: { gone: { reps: "5", load: "40" }, a: { reps: "8", load: "60" } },
      }),
      fresh,
    );
    expect(r.sets.gone).toBeUndefined();
    expect(r.roundEx).toEqual({ a: { reps: "8", load: "60" } });
  });

  it("dissolves a superset whose partner has gone rather than rendering a group of one", () => {
    const r = restoreSnapshot(
      snapshot({ supersetGroups: { g0: ["a", "gone"], g1: ["a", "b"] } }),
      fresh,
    );
    expect(r.supersetGroups).toEqual({ g1: ["a", "b"] });
  });

  it("refuses a draft from an older snapshot version rather than guessing at it", () => {
    const stale = { ...snapshot({ sets: { a: [set({ done: true })] } }), version: PROGRESS_VERSION - 1 };
    const r = restoreSnapshot(stale, fresh);
    expect(r.restored).toBe(false);
    expect(r.sets).toEqual(fresh);
  });

  it("restores nothing when there is no draft", () => {
    expect(restoreSnapshot(null, fresh)).toMatchObject({ restored: false, sets: fresh });
  });
});

/**
 * Travel mode and crash-safety have to work together, and the failure is silent
 * if they don't: a stand-in exists only in the client until the workout is
 * submitted, so it is never in the fresh prefill. Treated like any other
 * unknown id it would be filtered out on restore, and the athlete who swapped
 * an exercise and then lost their phone would get the programmed exercise back
 * with their logged sets gone.
 */
describe("restoreSnapshot with travel-mode stand-ins", () => {
  const fresh: ProgressSets = { squat: [set()], bench: [set()] };
  const standIn: Exercise = { ...ex("swap:squat"), name: "Back Dumbbell Squat", libraryExerciseId: "lib-1" };
  const draft = snapshot({
    sets: { "swap:squat": [set({ done: true, load: "40" })], bench: [set({ done: true })] },
    swaps: { squat: standIn },
  });

  it("brings the stand-in back", () => {
    expect(restoreSnapshot(draft, fresh).swaps).toEqual({ squat: standIn });
  });

  it("keeps the sets logged against it — the whole point of checkpointing", () => {
    const r = restoreSnapshot(draft, fresh);
    expect(r.sets["swap:squat"]).toEqual([set({ done: true, load: "40" })]);
  });

  it("leaves the replaced exercise's own prefill alone", () => {
    // The programmed squat is still in the session; the swap sits over it.
    expect(restoreSnapshot(draft, fresh).sets.squat).toEqual(fresh.squat);
  });

  it("drops a stand-in whose programmed slot has gone from the session", () => {
    const r = restoreSnapshot(draft, { bench: [set()] });
    expect(r.swaps).toEqual({});
    expect(r.sets["swap:squat"]).toBeUndefined();
  });

  it("restores a draft written before travel mode existed", () => {
    const old = snapshot({ sets: { squat: [set({ done: true })] } });
    expect(restoreSnapshot(old, fresh).swaps).toEqual({});
  });

  it("counts a stand-in's logged sets as work worth resuming", () => {
    expect(hasLoggedWork(draft)).toBe(true);
    const untouched = snapshot({ sets: { "swap:squat": [set()] }, swaps: { squat: standIn } });
    expect(hasLoggedWork(untouched)).toBe(false);
  });
});
