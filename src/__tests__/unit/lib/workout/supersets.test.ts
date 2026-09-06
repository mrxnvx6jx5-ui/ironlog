import { describe, expect, it } from "vitest";
import {
  completesRestGroup,
  isRoundComplete,
  roundEntries,
  isSupersetSection,
  restSecondsFor,
  shouldStartRest,
  supersetPeers,
  type SetLike,
} from "@/lib/workout/supersets";
import type { Exercise, Section } from "@/lib/workout/session-view";

/**
 * The rule this encodes: a superset rests at the end of the round, not after
 * each exercise in it. Ticking A in an A/B pair used to start the countdown
 * while the athlete was still walking to B.
 */

function ex(id: string): Exercise {
  return {
    id, name: id, role: null, sectionId: null, sets: 3, warmupSets: 0, reps: "8",
    loadTarget: null, restSeconds: null, supersetGroup: null, library: null,
  };
}

const section = (key: string, ids: string[], type?: string): Section => ({
  key, label: key, type, exercises: ids.map(ex),
});

/** Sets as `done` flags, e.g. "xx." = two ticked then one not. */
const row = (pattern: string): SetLike[] => [...pattern].map((c) => ({ done: c === "x" }));

describe("isSupersetSection", () => {
  it("recognises a programmed superset and a derived one", () => {
    expect(isSupersetSection({ type: "superset", key: "s1" })).toBe(true);
    expect(isSupersetSection({ type: undefined, key: "ss-A" })).toBe(true);
    expect(isSupersetSection({ type: "reps", key: "main" })).toBe(false);
    expect(isSupersetSection({ type: "amrap", key: "finisher" })).toBe(false);
  });
});

describe("supersetPeers", () => {
  it("maps every member of a programmed superset to the whole group", () => {
    const peers = supersetPeers([section("s1", ["a", "b"], "superset")]);
    expect(peers.a).toEqual(["a", "b"]);
    expect(peers.b).toEqual(["a", "b"]);
  });

  it("leaves straight-sets exercises out entirely", () => {
    const peers = supersetPeers([section("main", ["a", "b"], "reps")]);
    expect(peers).toEqual({});
  });

  it("ignores a superset section that has only one exercise left in it", () => {
    expect(supersetPeers([section("s1", ["a"], "superset")])).toEqual({});
  });

  it("includes groups the athlete built mid-workout", () => {
    const peers = supersetPeers([section("main", ["a", "b"], "reps")], { g0: ["a", "b"] });
    expect(peers.a).toEqual(["a", "b"]);
  });

  it("lets a mid-workout pairing override the programmed grouping", () => {
    // The athlete regrouped a/b/c into a/c during the session; that's the later
    // and more deliberate decision.
    const peers = supersetPeers([section("s1", ["a", "b", "c"], "superset")], { g0: ["a", "c"] });
    expect(peers.a).toEqual(["a", "c"]);
    expect(peers.c).toEqual(["a", "c"]);
    expect(peers.b).toEqual(["a", "b", "c"]);
  });

  it("ignores a degenerate client group", () => {
    expect(supersetPeers([], { g0: ["a"] })).toEqual({});
  });
});

describe("isRoundComplete", () => {
  it("is complete only once every exercise in the round is ticked", () => {
    expect(isRoundComplete(["a", "b"], { a: row("x"), b: row(".") }, 0)).toBe(false);
    expect(isRoundComplete(["a", "b"], { a: row("x"), b: row("x") }, 0)).toBe(true);
  });

  it("judges the round that was ticked, not the whole exercise", () => {
    const sets = { a: row("xx"), b: row("x.") };
    expect(isRoundComplete(["a", "b"], sets, 0)).toBe(true);
    expect(isRoundComplete(["a", "b"], sets, 1)).toBe(false);
  });

  it("doesn't wait on an exercise that has run out of sets", () => {
    // B has two sets, A has three — A's third round is its own.
    const sets = { a: row("xxx"), b: row("xx") };
    expect(isRoundComplete(["a", "b"], sets, 2)).toBe(true);
  });

  it("is not complete when no one has a set at that position", () => {
    expect(isRoundComplete(["a", "b"], { a: row("x"), b: row("x") }, 5)).toBe(false);
  });
});

describe("shouldStartRest", () => {
  const peers = supersetPeers([section("s1", ["a", "b"], "superset")]);

  it("does not start rest part-way through a superset round", () => {
    expect(shouldStartRest("a", 0, { a: row("x"), b: row(".") }, peers)).toBe(false);
  });

  it("starts rest when the tick finishes the round", () => {
    expect(shouldStartRest("b", 0, { a: row("x"), b: row("x") }, peers)).toBe(true);
  });

  it("starts rest immediately for a straight-sets exercise", () => {
    expect(shouldStartRest("solo", 0, { solo: row("x") }, peers)).toBe(true);
  });

  it("handles a three-movement circuit", () => {
    const circuit = supersetPeers([section("s1", ["a", "b", "c"], "superset")]);
    const two = { a: row("x"), b: row("x"), c: row(".") };
    expect(shouldStartRest("b", 0, two, circuit)).toBe(false);
    expect(shouldStartRest("c", 0, { ...two, c: row("x") }, circuit)).toBe(true);
  });
});

describe("restSecondsFor", () => {
  it("rests for the longest of the movements that finished together", () => {
    expect(restSecondsFor(["a", "b"], { a: 90, b: 60 }, 90)).toBe(90);
    expect(restSecondsFor(["a", "b"], { a: 45, b: 120 }, 90)).toBe(120);
  });

  it("does not depend on the order the athlete worked through the round", () => {
    const rests = { a: 90, b: 60 };
    expect(restSecondsFor(["a", "b"], rests, 90)).toBe(restSecondsFor(["b", "a"], rests, 90));
  });

  it("falls back per exercise where the program didn't say", () => {
    expect(restSecondsFor(["a", "b"], { a: 30 }, 90)).toBe(90);
    expect(restSecondsFor(["solo"], {}, 75)).toBe(75);
  });

  it("respects a deliberate zero", () => {
    expect(restSecondsFor(["a", "b"], { a: 0, b: 0 }, 90)).toBe(0);
  });

  it("is zero for nothing at all", () => {
    expect(restSecondsFor([], { a: 90 }, 90)).toBe(0);
  });
});

describe("completesRestGroup", () => {
  const peers = supersetPeers([section("s1", ["a", "b"], "superset")]);

  it("is true when the whole block is logged at once", () => {
    expect(completesRestGroup(["a", "b"], peers)).toBe(true);
  });

  it("is false when only one movement of the pair is logged", () => {
    expect(completesRestGroup(["a"], peers)).toBe(false);
  });

  it("is true for a lone exercise, which rests on its own", () => {
    expect(completesRestGroup(["solo"], peers)).toBe(true);
  });

  it("is false for nothing at all", () => {
    expect(completesRestGroup([], peers)).toBe(false);
  });
});

/**
 * Per-side rounds. A timed "30s each side" movement logs two entries per round
 * — left, then right — so a round is no longer one array position. Rest belongs
 * after the second side, superset or not; half a round is not the end of one.
 */
describe("per-side rounds", () => {
  const strides = { a: 2, b: 1 };

  it("groups a per-side movement's entries into pairs", () => {
    const sets = { a: row("xx.."), b: row("x.") };
    expect(roundEntries("a", sets, 0, strides)).toEqual([{ done: true }, { done: true }]);
    expect(roundEntries("a", sets, 1, strides)).toEqual([{ done: false }, { done: false }]);
    expect(roundEntries("b", sets, 0, strides)).toEqual([{ done: true }]);
  });

  it("runs out rather than wrapping", () => {
    expect(roundEntries("a", { a: row("xx") }, 1, strides)).toEqual([]);
  });

  it("defaults to one entry a round when no stride is given", () => {
    // Every existing caller passes no strides at all, and must keep behaving
    // exactly as it did.
    expect(roundEntries("a", { a: row("x.") }, 0)).toEqual([{ done: true }]);
    expect(roundEntries("a", { a: row("x.") }, 1)).toEqual([{ done: false }]);
  });

  it("does not rest on a straight-sets movement until both sides are done", () => {
    const peers = {}; // not a superset — a lone per-side exercise
    // Left ticked, right still open: the athlete is mid-round.
    expect(shouldStartRest("a", 0, { a: row("x...") }, peers, strides)).toBe(false);
    // Right ticked too: the round is over, rest starts.
    expect(shouldStartRest("a", 1, { a: row("xx..") }, peers, strides)).toBe(true);
  });

  it("rests a superset only once every movement has finished the round", () => {
    const peers = { a: ["a", "b"], b: ["a", "b"] };
    // a's round 1 is complete (both sides), but b hasn't been ticked.
    expect(shouldStartRest("a", 1, { a: row("xx.."), b: row("..") }, peers, strides)).toBe(false);
    // b ticked: round 1 is done for the block.
    expect(shouldStartRest("b", 0, { a: row("xx.."), b: row("x.") }, peers, strides)).toBe(true);
  });

  it("maps b's position 1 to round 2, not to a's right side", () => {
    // The trap the stride fixes: comparing raw positions would judge b's set 2
    // against a's right side of round 1 and rest a round early.
    const peers = { a: ["a", "b"], b: ["a", "b"] };
    const sets = { a: row("xx.."), b: row("xx") };
    expect(isRoundComplete(["a", "b"], sets, 0, strides)).toBe(true);
    expect(isRoundComplete(["a", "b"], sets, 1, strides)).toBe(false); // a's round 2 is untouched
    expect(shouldStartRest("b", 1, sets, peers, strides)).toBe(false);
  });
});
