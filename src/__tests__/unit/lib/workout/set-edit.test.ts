import { describe, expect, it } from "vitest";
import { removeSetAt, restoreRemoved } from "@/lib/workout/set-edit";
import { checkpointSignature, type ProgressSets } from "@/lib/workout/progress";
import type { Exercise, Section } from "@/lib/workout/session-view";

const set = (over: Partial<{ reps: string; load: string; done: boolean; warmup: boolean }> = {}) => ({
  reps: "8", load: "60", done: false, warmup: false, ...over,
});

function ex(id: string): Exercise {
  return {
    id, name: id, role: null, sectionId: null, sets: 3, warmupSets: 0, reps: "8",
    loadTarget: null, restSeconds: null, supersetGroup: null, library: null,
  };
}

const section = (key: string, ids: string[]): Section => ({ key, label: key, exercises: ids.map(ex) });

describe("removeSetAt / restoreRemoved", () => {
  it("removes the round at the tapped index and leaves the rest untouched", () => {
    const entries = [set({ reps: "5" }), set({ reps: "6" }), set({ reps: "7" })];
    const result = removeSetAt(entries, 1, 1);
    expect(result).not.toBeNull();
    expect(result!.sets).toEqual([set({ reps: "5" }), set({ reps: "7" })]);
    expect(result!.removed).toEqual({ startIndex: 1, entries: [set({ reps: "6" })] });
  });

  it("refuses to remove the last remaining round", () => {
    expect(removeSetAt([set()], 0, 1)).toBeNull();
    // A per-side pair is one round — can't drop below it either.
    expect(removeSetAt([set({ reps: "L" }), set({ reps: "R" })], 0, 2)).toBeNull();
  });

  it("undo restores the exact values and position of a plain set", () => {
    const entries = [set({ reps: "5", load: "40" }), set({ reps: "6", load: "50" }), set({ reps: "7", load: "60" })];
    const removal = removeSetAt(entries, 1, 1)!;
    const restored = restoreRemoved(removal.sets, removal.removed);
    expect(restored).toEqual(entries);
  });

  it("undo on a per-side pair restores both sides together, left leading, at the original index", () => {
    // Round 0: L/R, round 1: L/R — tap index 2 (round 1's left) removes the
    // whole round, not just the left entry.
    const entries = [
      set({ reps: "1", load: "10" }), // round 0 L
      set({ reps: "1", load: "10" }), // round 0 R
      set({ reps: "1", load: "12" }), // round 1 L
      set({ reps: "1", load: "12" }), // round 1 R
      set({ reps: "1", load: "14" }), // round 2 L
      set({ reps: "1", load: "14" }), // round 2 R
    ];
    const removal = removeSetAt(entries, 2, 2)!;
    expect(removal.removed.entries).toHaveLength(2);
    expect(removal.sets).toHaveLength(4);

    const restored = restoreRemoved(removal.sets, removal.removed);
    expect(restored).toEqual(entries);
    // Round 1 is whole again, left still leading.
    expect(restored[2]).toEqual(set({ reps: "1", load: "12" }));
    expect(restored[3]).toEqual(set({ reps: "1", load: "12" }));
  });

  it("undo after the array has since shrunk clamps to the new end rather than throwing", () => {
    const entries = [set({ reps: "5" }), set({ reps: "6" }), set({ reps: "7" })];
    const removal = removeSetAt(entries, 2, 1)!; // removed round 2 (the last), startIndex 2
    // Something else trimmed the array further in the meantime, so index 2
    // no longer exists.
    const shrunk = removal.sets.slice(0, 1);
    expect(() => restoreRemoved(shrunk, removal.removed)).not.toThrow();
    expect(restoreRemoved(shrunk, removal.removed)).toEqual([shrunk[0], ...removal.removed.entries]);
  });
});

describe("saved progress stays correct across a remove and an undo", () => {
  it("a remove that completes an exercise is checkpoint-worthy; undoing it un-completes the exercise again", () => {
    const sections = [section("main", ["bench"])];
    // Two working sets: one done, one not — the exercise isn't complete yet.
    const before: ProgressSets = { bench: [set({ done: true }), set({ done: false })] };
    const sigBefore = checkpointSignature(sections, before, {}, {});
    expect(sigBefore).toBe("||"); // nothing complete

    // Removing the still-open set leaves only the done one — the exercise is
    // now complete, which is exactly the kind of change the checkpoint exists
    // to catch.
    const removal = removeSetAt(before.bench, 1, 1)!;
    const afterRemove: ProgressSets = { ...before, bench: removal.sets };
    const sigAfterRemove = checkpointSignature(sections, afterRemove, {}, {});
    expect(sigAfterRemove).toBe("bench|main|");

    // Undo puts the open set back — the exercise reverts to incomplete, and
    // the checkpoint signature reverts with it, matching where it started.
    const afterUndo: ProgressSets = { ...before, bench: restoreRemoved(afterRemove.bench, removal.removed) };
    expect(afterUndo.bench).toEqual(before.bench);
    const sigAfterUndo = checkpointSignature(sections, afterUndo, {}, {});
    expect(sigAfterUndo).toBe(sigBefore);
  });

  it("round-trips a per-side exercise through remove and undo with the checkpoint signature unchanged", () => {
    const sections = [section("main", ["carry"])];
    const before: ProgressSets = {
      carry: [
        set({ done: true }), set({ done: true }), // round 0, both sides done
        set({ done: false }), set({ done: false }), // round 1, open
      ],
    };
    const sigBefore = checkpointSignature(sections, before, {}, {});
    expect(sigBefore).toBe("||");

    const removal = removeSetAt(before.carry, 2, 2)!;
    const afterRemove: ProgressSets = { carry: removal.sets };
    expect(checkpointSignature(sections, afterRemove, {}, {})).toBe("carry|main|");

    const afterUndo: ProgressSets = { carry: restoreRemoved(afterRemove.carry, removal.removed) };
    expect(afterUndo).toEqual(before);
    expect(checkpointSignature(sections, afterUndo, {}, {})).toBe(sigBefore);
  });
});
