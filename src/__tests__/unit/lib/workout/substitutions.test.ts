import { describe, expect, it } from "vitest";
import {
  applySwaps,
  buildStandIn,
  equipmentLabel,
  findAlternatives,
  isSwapId,
  movementPattern,
  swapId,
  travelTier,
  type LibraryItem,
} from "@/lib/workout/substitutions";
import type { Exercise } from "@/lib/workout/session-view";

/**
 * Travel mode's matching. The behaviour worth pinning down is the ordering
 * rule — same movement before same muscle, most portable kit first — and the
 * exclusion of the very equipment the athlete hasn't got, which is the whole
 * reason the mode exists.
 */

let seq = 0;
const lib = (
  name: string,
  muscleGroup: string,
  equipment: string | null,
  category = "resistance",
): LibraryItem => ({ id: `lib-${++seq}`, name, category, muscleGroup, equipment });

const names = (items: { exercise: LibraryItem }[]) => items.map((a) => a.exercise.name);

describe("movementPattern", () => {
  it("reads the movement out of the library's naming convention", () => {
    expect(movementPattern("Back Barbell Squat")).toBe("squat");
    expect(movementPattern("Goblet Dumbbell Squat")).toBe("squat");
    expect(movementPattern("Flat Barbell Bench Press")).toBe("horizontal-push");
    expect(movementPattern("Push-up")).toBe("horizontal-push");
    expect(movementPattern("Wide-Grip Lat Pulldown")).toBe("vertical-pull");
    expect(movementPattern("Conventional Barbell Deadlift")).toBe("hip-hinge");
  });

  it("resolves the names that overlap, which is what the rule order is for", () => {
    // "Leg Curl" contains "curl"; "Upright Row" contains "row"; a split squat
    // is lunge mechanics despite containing "squat".
    expect(movementPattern("Lying Machine Leg Curl")).toBe("leg-curl");
    expect(movementPattern("Barbell Biceps Curl")).toBe("biceps-curl");
    // The library splices equipment into the middle of a name, so the two
    // words of "Upright Row" are not always adjacent.
    expect(movementPattern("Upright Barbell Row")).toBe("upright-row");
    expect(movementPattern("Barbell Upright Row")).toBe("upright-row");
    expect(movementPattern("Bent-Over Barbell Row")).toBe("horizontal-pull");
    expect(movementPattern("Bulgarian Split Dumbbell Lunge")).toBe("lunge");
    expect(movementPattern("Single-Leg Machine Leg Extension")).toBe("leg-extension");
    expect(movementPattern("Cable Triceps Pushdown")).toBe("triceps-extension");
    expect(movementPattern("Machine Back Extension")).toBe("hip-hinge");
  });

  it("says nothing rather than guessing at a name it doesn't know", () => {
    expect(movementPattern("Turkish Get-Up")).toBeNull();
  });
});

describe("travelTier", () => {
  it("orders kit by how likely it is to be where you're training", () => {
    expect(travelTier("bodyweight")).toBeLessThan(travelTier("bands"));
    expect(travelTier("bands")).toBeLessThan(travelTier("dumbbell"));
    expect(travelTier("dumbbell")).toBeLessThan(travelTier("machine"));
    expect(travelTier("machine")).toBeLessThan(travelTier("barbell"));
  });

  it("puts unknown kit mid-table rather than assuming either way", () => {
    expect(travelTier("sandbag")).toBe(travelTier("machine"));
    expect(travelTier(null)).toBe(travelTier("machine"));
  });
});

describe("findAlternatives", () => {
  const squat = {
    libraryExerciseId: "prog-squat",
    name: "Back Barbell Squat",
    category: "resistance",
    muscleGroup: "quads",
    equipment: "barbell",
  };

  const library = [
    lib("Front Barbell Squat", "quads", "barbell"), // same missing kit — useless
    lib("Goblet Dumbbell Squat", "quads", "dumbbell"),
    lib("Bodyweight Squat", "quads", "bodyweight"),
    lib("Leg Press", "quads", "machine"),
    lib("Single-Leg Machine Leg Extension", "quads", "machine"),
    lib("Flat Dumbbell Bench Press", "chest", "dumbbell"), // wrong muscle entirely
    lib("Rowing Machine", "full_body", "machine", "cardio"), // wrong category
  ];

  it("offers the alternatives the athlete would expect", () => {
    // The case from the brief: no barbell, so dumbbell / leg press / bodyweight.
    expect(names(findAlternatives(squat, library))).toEqual([
      "Bodyweight Squat",
      "Goblet Dumbbell Squat",
      "Leg Press",
      "Single-Leg Machine Leg Extension",
    ]);
  });

  it("drops the equipment the athlete hasn't got", () => {
    expect(names(findAlternatives(squat, library))).not.toContain("Front Barbell Squat");
  });

  it("keeps bodyweight options when the programmed exercise is itself bodyweight", () => {
    const pushup = { name: "Push-up", category: "resistance", muscleGroup: "chest", equipment: "bodyweight" };
    const chest = [lib("Diamond Push-up", "chest", "bodyweight"), lib("Flat Dumbbell Bench Press", "chest", "dumbbell")];
    expect(names(findAlternatives(pushup, chest))).toEqual(["Diamond Push-up", "Flat Dumbbell Bench Press"]);
  });

  it("spreads the list across the kit on offer instead of six of the same thing", () => {
    // Ranking purely by portability returns nothing but bodyweight squats,
    // which is useless to someone standing in front of a dumbbell rack.
    const manySquats = [
      lib("Pistol Squat", "quads", "bodyweight"),
      lib("Cossack Squat", "quads", "bodyweight"),
      lib("Sissy Squat", "quads", "bodyweight"),
      lib("Shrimp Squat", "quads", "bodyweight"),
      lib("Back Dumbbell Squat", "quads", "dumbbell"),
      lib("Back Machine Squat", "quads", "machine"),
    ];
    const kit = findAlternatives(squat, manySquats, { limit: 3 }).map((a) => a.equipmentLabel);
    expect(new Set(kit).size).toBe(3);
  });

  it("leads each kind of kit with the closest thing to what was programmed", () => {
    const dumbbells = [
      lib("Cossack Dumbbell Squat", "quads", "dumbbell"),
      lib("Back Dumbbell Squat", "quads", "dumbbell"), // shares "Back" with the programmed lift
    ];
    expect(names(findAlternatives(squat, dumbbells))[0]).toBe("Back Dumbbell Squat");
  });

  it("prefers the plain variant over a qualified one, all else equal", () => {
    const curl = { name: "Barbell Biceps Curl", category: "resistance", muscleGroup: "biceps", equipment: "barbell" };
    const curls = [
      lib("Concentration Dumbbell Biceps Curl", "biceps", "dumbbell"),
      lib("Dumbbell Biceps Curl", "biceps", "dumbbell"),
    ];
    expect(names(findAlternatives(curl, curls))[0]).toBe("Dumbbell Biceps Curl");
  });

  it("puts the same movement ahead of merely the same muscle within a kind of kit", () => {
    const machines = [
      lib("Leg Press", "quads", "machine"), // same muscle, different movement
      lib("Hack Machine Squat", "quads", "machine"), // same movement
    ];
    expect(names(findAlternatives(squat, machines))[0]).toBe("Hack Machine Squat");
  });

  it("labels why each is offered, so the dropdown can say", () => {
    const byName = new Map(findAlternatives(squat, library).map((a) => [a.exercise.name, a]));
    expect(byName.get("Goblet Dumbbell Squat")?.match).toBe("same-movement");
    expect(byName.get("Leg Press")?.match).toBe("same-muscle");
    expect(byName.get("Goblet Dumbbell Squat")?.equipmentLabel).toBe("Dumbbells");
  });

  it("never suggests the exercise it is replacing", () => {
    const withSelf = [...library, lib("Back Barbell Squat", "quads", "barbell")];
    expect(names(findAlternatives(squat, withSelf))).not.toContain("Back Barbell Squat");

    // Also by library id, for a row whose name has since been edited.
    const renamed: LibraryItem = { id: "prog-squat", name: "Back Squat (old name)", category: "resistance", muscleGroup: "quads", equipment: "dumbbell" };
    expect(names(findAlternatives(squat, [...library, renamed]))).not.toContain("Back Squat (old name)");
  });

  it("won't cross categories — a cardio machine is not a stand-in for a squat", () => {
    expect(names(findAlternatives(squat, library))).not.toContain("Rowing Machine");
  });

  it("caps the list so the dropdown stays usable", () => {
    const many = Array.from({ length: 20 }, (_, i) => lib(`Dumbbell Squat ${i}`, "quads", "dumbbell"));
    expect(findAlternatives(squat, many)).toHaveLength(6);
    expect(findAlternatives(squat, many, { limit: 3 })).toHaveLength(3);
  });

  it("is deterministic for the same inputs", () => {
    expect(names(findAlternatives(squat, library))).toEqual(names(findAlternatives(squat, [...library].reverse())));
  });

  it("falls back to muscle group for a movement it can't name", () => {
    const odd = { name: "Turkish Get-Up", category: "resistance", muscleGroup: "quads", equipment: "kettlebell" };
    expect(names(findAlternatives(odd, library))).toContain("Leg Press");
  });

  it("returns nothing rather than something irrelevant when there's no match", () => {
    const calves = { name: "Standing Calf Raise", category: "resistance", muscleGroup: "calves", equipment: "machine" };
    expect(findAlternatives(calves, library)).toEqual([]);
  });
});

const ex = (over: Partial<Exercise> & { id: string }): Exercise => ({
  name: over.id, role: null, sectionId: null, order: 0, sets: 3, warmupSets: 0,
  reps: "8", loadTarget: null, restSeconds: null, supersetGroup: null, library: null,
  ...over,
});

const squat = ex({
  id: "squat", name: "Back Barbell Squat", order: 0, role: "core", sectionId: "main",
  supersetGroup: "A", sets: 5, warmupSets: 3, reps: "5", loadTarget: 120, restSeconds: 180,
});
const bench = ex({ id: "bench", name: "Flat Barbell Bench Press", order: 1, sectionId: "main" });
const dumbbellSquat = lib("Back Dumbbell Squat", "quads", "dumbbell");

describe("buildStandIn", () => {
  it("inherits the work — a substitution changes the movement, not the dose", () => {
    expect(buildStandIn(squat, dumbbellSquat)).toMatchObject({
      name: "Back Dumbbell Squat",
      libraryExerciseId: dumbbellSquat.id,
      sets: 5,
      warmupSets: 3,
      reps: "5",
      restSeconds: 180,
    });
  });

  it("drops the load target — the programmed weight belongs to the programmed lift", () => {
    expect(buildStandIn(squat, dumbbellSquat).loadTarget).toBeNull();
  });

  it("carries the library's own muscle and kit, for the summaries that read them", () => {
    expect(buildStandIn(squat, dumbbellSquat).library).toMatchObject({
      muscleGroup: "quads",
      equipment: "dumbbell",
      category: "resistance",
    });
  });

  it("takes an id tied to the slot, which can never be mistaken for a real row", () => {
    const standIn = buildStandIn(squat, dumbbellSquat);
    expect(isSwapId(standIn.id)).toBe(true);
    expect(standIn.id).toBe(swapId("squat"));
    expect(isSwapId(squat.id)).toBe(false);
    // Stable, so re-rendering doesn't orphan the sets logged against it.
    expect(buildStandIn(squat, dumbbellSquat).id).toBe(standIn.id);
  });
});

describe("applySwaps", () => {
  const session = [squat, bench];
  const standIn = buildStandIn(squat, dumbbellSquat);

  it("leaves the session alone when nothing is swapped", () => {
    expect(applySwaps(session, {})).toBe(session);
  });

  it("puts the stand-in in the slot of the exercise it replaces", () => {
    const out = applySwaps(session, { squat: standIn });
    expect(out.map((e) => e.name)).toEqual(["Back Dumbbell Squat", "Flat Barbell Bench Press"]);
  });

  it("keeps the slot's position, role, section and superset", () => {
    const [first] = applySwaps(session, { squat: standIn });
    expect(first).toMatchObject({ order: 0, role: "core", sectionId: "main", supersetGroup: "A" });
  });

  it("never leaves the replaced exercise in the list as well", () => {
    const out = applySwaps(session, { squat: standIn });
    expect(out.map((e) => e.id)).not.toContain("squat");
    expect(out).toHaveLength(2);
  });

  it("handles every slot being swapped at once", () => {
    const benchStandIn = buildStandIn(bench, lib("Push-up", "chest", "bodyweight"));
    const out = applySwaps(session, { squat: standIn, bench: benchStandIn });
    expect(out.map((e) => e.name)).toEqual(["Back Dumbbell Squat", "Push-up"]);
  });

  it("ignores a swap for an exercise that isn't in the session", () => {
    const out = applySwaps(session, { "not-here": standIn });
    expect(out.map((e) => e.name)).toEqual(["Back Barbell Squat", "Flat Barbell Bench Press"]);
  });
});

describe("equipmentLabel", () => {
  it("uses the shared labels, and title-cases anything new", () => {
    expect(equipmentLabel("dumbbell")).toBe("Dumbbells");
    expect(equipmentLabel("smith")).toBe("Smith");
    expect(equipmentLabel(null)).toBe("Unspecified");
  });
});
