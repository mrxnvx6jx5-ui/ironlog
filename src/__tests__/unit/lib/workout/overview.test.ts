import { describe, expect, it } from "vitest";
import { describeSets, workoutOverview, type SetLike } from "@/lib/workout/overview";
import type { Exercise, Section } from "@/lib/workout/session-view";

/**
 * The model behind "what's left?". The counts have to mean what an athlete
 * thinks they mean — working sets, not the warm-up ramp — and a time-capped
 * section must not invent a set count to pad the total.
 */

function ex(id: string, name = id): Exercise {
  return {
    id, name, role: null, sectionId: null, sets: 3, warmupSets: 0, reps: "8",
    loadTarget: null, restSeconds: null, supersetGroup: null, library: null,
  };
}

const section = (key: string, ids: string[], type?: string): Section => ({
  key, label: key.toUpperCase(), type, exercises: ids.map((id) => ex(id)),
});

const set = (done: boolean, warmup = false): SetLike => ({ done, warmup });
/** "xw." = done, warm-up, not done. */
const row = (pattern: string): SetLike[] =>
  [...pattern].map((c) => (c === "w" ? set(false, true) : set(c === "x")));

describe("workoutOverview", () => {
  const sections = [section("main", ["squat"]), section("acc", ["row", "curl"])];
  const sets = { squat: row("wwxx."), row: row("xxx"), curl: row("...") };

  it("counts working sets and ignores the warm-up ramp", () => {
    const o = workoutOverview(sections, sets);
    // squat: 3 working sets, 2 done — the two warm-ups don't appear anywhere.
    const squat = o.sections[0].exercises[0];
    expect(squat).toMatchObject({ done: 2, total: 3, complete: false });
  });

  it("totals the session", () => {
    const o = workoutOverview(sections, sets);
    expect(o).toMatchObject({ done: 5, total: 9, remaining: 4 });
  });

  it("marks an exercise complete only when every working set is ticked", () => {
    const o = workoutOverview(sections, sets);
    const [rowEx, curl] = o.sections[1].exercises;
    expect(rowEx.complete).toBe(true);
    expect(curl.complete).toBe(false);
  });

  it("marks a section complete when all of its work is done", () => {
    const o = workoutOverview(sections, { ...sets, curl: row("xxx"), squat: row("wwxxx") });
    expect(o.sections.map((s) => s.complete)).toEqual([true, true]);
    expect(o.remaining).toBe(0);
  });

  it("points at the first unfinished section, which is where the athlete is", () => {
    expect(workoutOverview(sections, sets).currentSectionKey).toBe("main");
    const done = workoutOverview(sections, { ...sets, squat: row("wwxxx") });
    expect(done.currentSectionKey).toBe("acc");
  });

  it("has no current section once the workout is finished", () => {
    const o = workoutOverview(sections, { squat: row("xxx"), row: row("xxx"), curl: row("xxx") });
    expect(o.currentSectionKey).toBeNull();
  });

  it("treats an exercise with no sets as unfinished rather than complete", () => {
    const o = workoutOverview([section("main", ["squat"])], { squat: [] });
    expect(o.sections[0].exercises[0]).toMatchObject({ done: 0, total: 0, complete: false });
  });
});

describe("workoutOverview with time-capped sections", () => {
  const sections = [section("main", ["squat"]), section("finisher", ["burpee"], "amrap")];
  const sets = { squat: row("xx."), burpee: row("...") };

  it("counts a rounds section as one unit of work, not a set count", () => {
    const o = workoutOverview(sections, sets, {});
    expect(o.sections[1]).toMatchObject({ rounds: true, complete: false, done: 0, total: 1 });
  });

  it("keeps the session set totals free of it, so 'sets left' stays honest", () => {
    const o = workoutOverview(sections, sets, {});
    expect(o).toMatchObject({ done: 2, total: 3, remaining: 1 });
  });

  it("is complete when the athlete says so, whatever its sets look like", () => {
    const o = workoutOverview(sections, sets, { finisher: true });
    expect(o.sections[1]).toMatchObject({ complete: true, done: 1 });
    expect(o.sections[1].exercises[0].complete).toBe(true);
  });

  it("still reports an unfinished rounds section as where the athlete is", () => {
    const o = workoutOverview(sections, { ...sets, squat: row("xxx") }, {});
    expect(o.currentSectionKey).toBe("finisher");
  });
});

describe("describeSets", () => {
  it("reads naturally", () => {
    expect(describeSets(0, 12)).toBe("0 of 12 sets");
    expect(describeSets(1, 1)).toBe("1 of 1 set");
  });
});
