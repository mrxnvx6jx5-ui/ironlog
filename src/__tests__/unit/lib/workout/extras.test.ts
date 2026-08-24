import { describe, expect, it } from "vitest";
import {
  leadingReps,
  matchesAvoid,
  parseAvoidTerms,
  prescribeExtra,
  readSessionOutcome,
  suggestExtras,
  type SessionExercise,
  type SessionOutcome,
} from "@/lib/workout/extras";
import type { LibraryItem } from "@/lib/workout/substitutions";

function ex(
  name: string,
  muscleGroup: string,
  over: Partial<SessionExercise> & { category?: string; equipment?: string | null } = {},
): SessionExercise {
  const { category = "resistance", equipment = "barbell", ...rest } = over;
  return {
    name,
    role: "accessory",
    sets: 3,
    reps: "10",
    libraryExerciseId: `lib-${name.toLowerCase().replace(/\s+/g, "-")}`,
    library: { category, muscleGroup, equipment },
    ...rest,
  };
}

function lib(name: string, muscleGroup: string, over: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id: `lib-${name.toLowerCase().replace(/\s+/g, "-")}`,
    name,
    category: "resistance",
    muscleGroup,
    equipment: "dumbbell",
    ...over,
  };
}

/** A typical push day: heavy bench, then chest accessories. No triceps work. */
const PUSH_DAY: SessionExercise[] = [
  ex("Band Pull-Apart", "shoulders", { role: "warmup", sets: 2, reps: "15", equipment: "bands" }),
  ex("Barbell Bench Press", "chest", { role: "core", sets: 4, reps: "5" }),
  ex("Incline Dumbbell Bench Press", "chest", { sets: 3, reps: "8", equipment: "dumbbell" }),
];

describe("leadingReps", () => {
  it("takes the first number of a range and tolerates prose", () => {
    expect(leadingReps("8-10")).toBe(8);
    expect(leadingReps("12")).toBe(12);
    expect(leadingReps("AMRAP")).toBeNull();
    expect(leadingReps(null)).toBeNull();
  });
});

describe("readSessionOutcome", () => {
  it("weights emphasis by working sets and by the core lift", () => {
    const outcome = readSessionOutcome({ exercises: PUSH_DAY });
    expect(outcome.emphasis[0].muscleGroup).toBe("chest");
    expect(outcome.emphasis[0].directExercises).toBe(2);
    expect(outcome.emphasis[0].share).toBeGreaterThan(0.9);
  });

  it("ignores warm-ups when deciding what the session is for", () => {
    const outcome = readSessionOutcome({ exercises: PUSH_DAY });
    // The warm-up is the only shoulder work, and it doesn't define the day.
    expect(outcome.emphasis.some((e) => e.muscleGroup === "shoulders")).toBe(false);
  });

  it("still counts a warm-up as trained, so it isn't suggested back", () => {
    const outcome = readSessionOutcome({ exercises: PUSH_DAY });
    expect(outcome.trained.names).toContain("band pull-apart");
    expect(outcome.trained.libraryExerciseIds).toContain("lib-band-pull-apart");
  });

  it("reads intensity from the rep ranges", () => {
    expect(readSessionOutcome({ exercises: [ex("Back Squat", "quads", { reps: "3", sets: 5 })] }).intensity)
      .toBe("strength");
    expect(readSessionOutcome({ exercises: [ex("Leg Press", "quads", { reps: "12", sets: 4 })] }).intensity)
      .toBe("hypertrophy");
    expect(readSessionOutcome({ exercises: [ex("Walking Lunge", "quads", { reps: "20", sets: 3 })] }).intensity)
      .toBe("endurance");
  });

  it("calls a session mixed when no rep band holds the majority of its volume", () => {
    const outcome = readSessionOutcome({
      exercises: [
        ex("Back Squat", "quads", { reps: "3", sets: 3 }),
        ex("Leg Extension", "quads", { reps: "20", sets: 3 }),
      ],
    });
    expect(outcome.intensity).toBe("mixed");
  });

  it("records the kit and the movement patterns already trained", () => {
    const outcome = readSessionOutcome({ exercises: PUSH_DAY });
    expect(outcome.equipment).toContain("barbell");
    expect(outcome.patterns).toContain("horizontal-push");
  });

  it("names the session by its emphasis and intensity", () => {
    expect(readSessionOutcome({ exercises: PUSH_DAY }).label).toBe("Chest · strength");
  });

  it("names two emphases in sentence case", () => {
    const outcome = readSessionOutcome({
      exercises: [
        ex("Barbell Back Squat", "quads", { role: "core", sets: 4, reps: "8" }),
        ex("Romanian Deadlift", "hamstrings", { sets: 3, reps: "10" }),
      ],
    });
    expect(outcome.label).toBe("Quads & hamstrings · hypertrophy");
  });

  it("names a non-resistance session by its modality", () => {
    const outcome = readSessionOutcome({
      exercises: [ex("Rowing Machine", "full_body", { category: "cardio", equipment: "machine", reps: "500" })],
    });
    expect(outcome.label).toBe("Cardio");
  });

  it("survives a session with no library metadata at all", () => {
    const outcome = readSessionOutcome({ exercises: [{ name: "Mystery Lift" }] });
    expect(outcome.emphasis).toEqual([]);
    expect(outcome.label).toBe("Today's session");
  });
});

describe("suggestExtras", () => {
  const LIBRARY: LibraryItem[] = [
    lib("Cable Triceps Pushdown", "triceps", { equipment: "cable" }),
    lib("Dumbbell Chest Fly", "chest"),
    lib("Cable Crossover", "chest", { equipment: "cable" }),
    lib("Dumbbell Lateral Raise", "shoulders"),
    lib("Seated Calf Raise", "calves", { equipment: "machine" }),
    lib("Barbell Back Squat", "quads", { equipment: "barbell" }),
    lib("Hanging Leg Raise", "core", { equipment: "bodyweight" }),
    lib("Barbell Bench Press", "chest", { equipment: "barbell" }),
  ];
  const outcome = readSessionOutcome({ exercises: PUSH_DAY });
  const names = (list: { exercise: LibraryItem }[]) => list.map((s) => s.exercise.name);

  it("offers the untrained muscle that backs up the day, and says why", () => {
    const triceps = suggestExtras(outcome, LIBRARY).find((s) => s.exercise.muscleGroup === "triceps");
    expect(triceps?.kind).toBe("fills-a-gap");
    expect(triceps?.reason).toContain("nothing has hit triceps directly yet");
  });

  it("ranks the untrained synergist above a third helping of the emphasis", () => {
    // Chest already has two exercises on this day; triceps has none. The extra
    // chest movement is still relevant, just worth less than the first triceps.
    const out = suggestExtras(outcome, LIBRARY);
    const rank = (name: string) => out.findIndex((s) => s.exercise.name === name);
    expect(rank("Cable Triceps Pushdown")).toBeLessThan(rank("Cable Crossover"));
  });

  it("drops exercises unrelated to the session's outcome", () => {
    const out = suggestExtras(outcome, LIBRARY);
    expect(names(out)).not.toContain("Seated Calf Raise");
    expect(names(out)).not.toContain("Barbell Back Squat");
  });

  it("never suggests something already in the session", () => {
    const out = suggestExtras(outcome, LIBRARY);
    expect(names(out)).not.toContain("Barbell Bench Press");
  });

  it("spreads the list across muscle groups rather than returning six of one", () => {
    const out = suggestExtras(outcome, LIBRARY, { limit: 3 });
    const groups = new Set(out.map((s) => s.exercise.muscleGroup));
    expect(groups.size).toBeGreaterThan(1);
  });

  it("does not float a weak filler above a strong second option", () => {
    // The old round-robin put one of every muscle group first, which ranked a
    // plank above a cable crossover on a chest day.
    const out = suggestExtras(outcome, LIBRARY);
    const rank = (name: string) => out.findIndex((s) => s.exercise.name === name);
    expect(rank("Cable Crossover")).toBeLessThan(rank("Hanging Leg Raise"));
  });

  it("does not repeat a gap reason once that gap is on the list", () => {
    const out = suggestExtras(outcome, [
      lib("Cable Triceps Pushdown", "triceps", { equipment: "cable" }),
      lib("Dumbbell Triceps Kickback", "triceps"),
    ]);
    expect(out[0].reason).toContain("nothing has hit triceps directly yet");
    expect(out[1].reason).toBe("Another way to add triceps work today.");
  });

  it("keeps core work on the list as a finisher whatever the day", () => {
    const core = suggestExtras(outcome, LIBRARY).find((s) => s.exercise.muscleGroup === "core");
    expect(core?.kind).toBe("finisher");
  });

  it("excludes the Olympic lifts — not a bonus exercise on a tired session", () => {
    const withOly = [...LIBRARY, lib("Power Clean", "full_body", { category: "olympic", equipment: "barbell" })];
    expect(names(suggestExtras(outcome, withOly))).not.toContain("Power Clean");
  });

  it("excludes anything on the athlete's avoid list", () => {
    const out = suggestExtras(outcome, LIBRARY, { avoid: "cable crossovers, upright rows" });
    expect(names(out)).not.toContain("Cable Crossover");
  });

  it("promotes a muscle group the athlete asked to prioritise", () => {
    const plain = suggestExtras(outcome, LIBRARY).find((s) => s.exercise.muscleGroup === "shoulders");
    const focused = suggestExtras(outcome, LIBRARY, { focusMuscleGroups: ["shoulders"] })
      .find((s) => s.exercise.muscleGroup === "shoulders");
    expect(focused!.score).toBeGreaterThan(plain!.score);
    expect(focused!.reason).toContain("asked to prioritise");
  });

  it("demotes a movement pattern the session already trained", () => {
    // Both are chest; only the fly is a pattern the session hasn't done.
    const out = suggestExtras(outcome, [
      lib("Dumbbell Chest Fly", "chest"),
      lib("Dumbbell Floor Press", "chest"),
    ]);
    expect(names(out)[0]).toBe("Dumbbell Chest Fly");
  });

  it("prefers kit that's already out", () => {
    const cableDay = readSessionOutcome({
      exercises: [ex("Cable Row", "back", { equipment: "cable", role: "core", sets: 4, reps: "10" })],
    });
    const out = suggestExtras(cableDay, [
      lib("Machine Biceps Curl", "biceps", { equipment: "machine" }),
      lib("Cable Biceps Curl", "biceps", { equipment: "cable" }),
    ]);
    expect(names(out)[0]).toBe("Cable Biceps Curl");
  });

  it("honours the limit", () => {
    expect(suggestExtras(outcome, LIBRARY, { limit: 2 })).toHaveLength(2);
  });

  it("returns nothing when the library is empty rather than throwing", () => {
    expect(suggestExtras(outcome, [])).toEqual([]);
  });

  it("attaches a prescription matched to the session", () => {
    const out = suggestExtras(outcome, LIBRARY);
    // PUSH_DAY is a strength session, so extras come in at 3×8.
    expect(out[0].prescription).toEqual({ sets: 3, reps: "8", restSeconds: 90 });
  });
});

describe("prescribeExtra", () => {
  const outcome = (intensity: SessionOutcome["intensity"]): SessionOutcome =>
    ({ ...readSessionOutcome({ exercises: PUSH_DAY }), intensity });

  it("follows the day's intensity for ordinary resistance work", () => {
    expect(prescribeExtra(outcome("strength"), lib("Dumbbell Chest Fly", "chest")).reps).toBe("8");
    expect(prescribeExtra(outcome("hypertrophy"), lib("Dumbbell Chest Fly", "chest")).reps).toBe("12");
    expect(prescribeExtra(outcome("endurance"), lib("Dumbbell Chest Fly", "chest")).reps).toBe("15");
    expect(prescribeExtra(outcome("mixed"), lib("Dumbbell Chest Fly", "chest")).reps).toBe("10");
  });

  it("prescribes a held movement in time, whatever the day is doing", () => {
    // A plank is not "3 × 15" — that prescription is the thing timed
    // exercises exist to stop.
    expect(prescribeExtra(outcome("strength"), lib("Plank", "core")))
      .toEqual({ sets: 3, reps: "1", restSeconds: 45, durationSeconds: 40 });
    expect(prescribeExtra(outcome("strength"), lib("Couch Stretch", "quads", { category: "mobility" })))
      .toEqual({ sets: 3, reps: "1", restSeconds: 45, durationSeconds: 30 });
  });

  it("overrides the day for core, conditioning and mobility", () => {
    expect(prescribeExtra(outcome("strength"), lib("Hanging Knee Raise", "core"))).toEqual({ sets: 3, reps: "15", restSeconds: 45 });
    expect(prescribeExtra(outcome("strength"), lib("Battle Ropes", "full_body", { category: "conditioning" })).reps).toBe("20");
    // A mobility drill that isn't a hold still gets reps.
    expect(prescribeExtra(outcome("strength"), lib("Cat-Camel Rotation", "core", { category: "mobility" })))
      .toEqual({ sets: 2, reps: "10", restSeconds: 45 });
  });
});

describe("the avoid list", () => {
  it("splits on the punctuation people actually type", () => {
    expect(parseAvoidTerms("Back squat, deadlift\nlunges; ok")).toEqual(["back squat", "deadlift", "lunges"]);
    expect(parseAvoidTerms(null)).toEqual([]);
  });

  it("matches across the equipment word the library splices into a name", () => {
    expect(matchesAvoid("Back Barbell Squat", ["back squat"])).toBe(true);
  });

  it("matches a plural term against a singular name", () => {
    expect(matchesAvoid("Walking Dumbbell Lunge", ["lunges"])).toBe(true);
  });

  it("does not match on one shared word", () => {
    expect(matchesAvoid("Front Barbell Squat", ["squat jumps"])).toBe(false);
    expect(matchesAvoid("Barbell Bench Press", [])).toBe(false);
  });
});
