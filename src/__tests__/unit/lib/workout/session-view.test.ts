import { describe, expect, it } from "vitest";
import {
  buildSections,
  equipmentSummary,
  focusSummary,
  formatTime,
  roleBadge,
  sectionsFromSession,
  titleCase,
  youTubeId,
  type Exercise,
  type Session,
} from "@/lib/workout/session-view";

function ex(over: Partial<Exercise> & { id: string }): Exercise {
  return {
    name: "Exercise", role: null, sectionId: null, sets: 3, warmupSets: 0,
    reps: "8", loadTarget: null, restSeconds: null, supersetGroup: null,
    library: null, ...over,
  };
}

const lib = (over: Partial<NonNullable<Exercise["library"]>>) => ({
  instructions: null, videoUrl: null, category: null, equipment: null, muscleGroup: null, ...over,
});

describe("formatTime", () => {
  it("formats minutes and zero-padded seconds", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(9)).toBe("0:09");
    expect(formatTime(90)).toBe("1:30");
    expect(formatTime(3661)).toBe("61:01");
  });
});

describe("titleCase", () => {
  it("replaces underscores and capitalises each word", () => {
    expect(titleCase("full_body")).toBe("Full Body");
    expect(titleCase("chest")).toBe("Chest");
  });
});

describe("roleBadge", () => {
  it("marks warm-up and core lifts, and nothing else", () => {
    expect(roleBadge("warmup")).toEqual({ text: "Warm-up", tone: "eucalypt" });
    expect(roleBadge("core")).toEqual({ text: "Core lift", tone: "ochre" });
    expect(roleBadge("accessory")).toBeNull();
    expect(roleBadge(null)).toBeNull();
  });
});

describe("buildSections", () => {
  it("groups consecutive exercises sharing a section", () => {
    const sections = buildSections([
      ex({ id: "a", role: "warmup" }),
      ex({ id: "b", role: "warmup" }),
      ex({ id: "c", role: "core" }),
    ]);
    expect(sections.map((s) => s.key)).toEqual(["warmup", "core"]);
    expect(sections[0].exercises).toHaveLength(2);
  });

  it("starts a new section when the same key recurs non-consecutively", () => {
    const sections = buildSections([
      ex({ id: "a", role: "warmup" }),
      ex({ id: "b", role: "core" }),
      ex({ id: "c", role: "warmup" }),
    ]);
    expect(sections.map((s) => s.key)).toEqual(["warmup", "core", "warmup"]);
  });

  it("names a 2-exercise superset group a superset and 3+ a circuit", () => {
    const pair = buildSections([
      ex({ id: "a", supersetGroup: "A" }),
      ex({ id: "b", supersetGroup: "A" }),
    ]);
    expect(pair[0].label).toBe("Superset A");

    const trio = buildSections([
      ex({ id: "a", supersetGroup: "A" }),
      ex({ id: "b", supersetGroup: "A" }),
      ex({ id: "c", supersetGroup: "A" }),
    ]);
    expect(trio[0].label).toBe("Circuit A");
  });

  it("routes conditioning and plyometric work to a finisher", () => {
    const sections = buildSections([ex({ id: "a", library: lib({ category: "conditioning" }) })]);
    expect(sections[0].key).toBe("finisher");
  });

  it("calls a lone accessory-only session 'Workout', and 'Exercises' when there are several", () => {
    expect(buildSections([ex({ id: "a" })])[0].label).toBe("Workout");
    const many = buildSections([
      ex({ id: "a" }),
      ex({ id: "b", library: lib({ category: "conditioning" }) }),
    ]);
    expect(many[0].label).toBe("Exercises");
  });

  it("keeps the plain 'Accessories' label when a main lift is present", () => {
    const sections = buildSections([ex({ id: "a", role: "core" }), ex({ id: "b" })]);
    expect(sections[1].label).toBe("Accessories");
  });

  it("returns nothing for an empty session", () => {
    expect(buildSections([])).toEqual([]);
  });
});

describe("sectionsFromSession", () => {
  const withSections: Session = {
    id: "s", name: "Day 1",
    sections: [
      { id: "sec-2", name: "Main", type: "reps", order: 2, timeCapSeconds: null, workSeconds: null, restSeconds: null, setsPerRound: null, roundRestSeconds: null, rounds: null },
      { id: "sec-1", name: "Warm-up", type: "reps", order: 1, timeCapSeconds: null, workSeconds: null, restSeconds: null, setsPerRound: null, roundRestSeconds: null, rounds: null },
    ],
    exercises: [
      ex({ id: "b", sectionId: "sec-2", order: 2 }),
      ex({ id: "a", sectionId: "sec-2", order: 1 }),
      ex({ id: "w", sectionId: "sec-1", order: 1 }),
    ],
  };

  it("prefers explicit sections, ordered by their order field", () => {
    const out = sectionsFromSession(withSections);
    expect(out.map((s) => s.label)).toEqual(["Warm-up", "Main"]);
  });

  it("sorts exercises within a section by order", () => {
    const main = sectionsFromSession(withSections)[1];
    expect(main.exercises.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("falls back to derived grouping when no sections exist", () => {
    const derived = sectionsFromSession({
      id: "s", name: "Day 1",
      exercises: [ex({ id: "a", role: "warmup" }), ex({ id: "b", role: "core" })],
    });
    expect(derived.map((s) => s.key)).toEqual(["warmup", "core"]);
  });

  it("yields an empty section rather than dropping it when nothing maps to it", () => {
    const out = sectionsFromSession({
      id: "s", name: "Day 1",
      sections: [{ id: "sec-1", name: "Empty", type: "reps", order: 1, timeCapSeconds: null, workSeconds: null, restSeconds: null, setsPerRound: null, roundRestSeconds: null, rounds: null }],
      exercises: [],
    });
    expect(out).toHaveLength(1);
    expect(out[0].exercises).toEqual([]);
  });
});

describe("equipmentSummary", () => {
  it("maps known equipment to friendly names, sorted and deduplicated", () => {
    expect(equipmentSummary([
      ex({ id: "a", library: lib({ equipment: "dumbbell" }) }),
      ex({ id: "b", library: lib({ equipment: "barbell" }) }),
      ex({ id: "c", library: lib({ equipment: "barbell" }) }),
    ])).toEqual(["Barbell", "Dumbbells"]);
  });

  it("title-cases anything not in the label map", () => {
    expect(equipmentSummary([ex({ id: "a", library: lib({ equipment: "sled_harness" }) })]))
      .toEqual(["Sled Harness"]);
  });

  it("ignores exercises with no equipment", () => {
    expect(equipmentSummary([ex({ id: "a" }), ex({ id: "b", library: lib({}) })])).toEqual([]);
  });
});

describe("focusSummary", () => {
  it("lists muscle groups in first-seen order with an ampersand before the last", () => {
    expect(focusSummary([
      ex({ id: "a", library: lib({ muscleGroup: "chest" }) }),
      ex({ id: "b", library: lib({ muscleGroup: "triceps" }) }),
      ex({ id: "c", library: lib({ muscleGroup: "shoulders" }) }),
    ])).toBe("Targets chest, triceps & shoulders.");
  });

  it("reads naturally for a single group", () => {
    expect(focusSummary([ex({ id: "a", library: lib({ muscleGroup: "back" }) })]))
      .toBe("Targets back.");
  });

  it("excludes warm-ups, which don't define the focus", () => {
    expect(focusSummary([
      ex({ id: "w", role: "warmup", library: lib({ muscleGroup: "calves" }) }),
      ex({ id: "a", library: lib({ muscleGroup: "back" }) }),
    ])).toBe("Targets back.");
  });

  it("returns an empty string when nothing has a muscle group", () => {
    expect(focusSummary([ex({ id: "a" })])).toBe("");
  });

  it("truncates past 20 words", () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      ex({ id: `e${i}`, library: lib({ muscleGroup: `group_${i}` }) }));
    const out = focusSummary(many);
    expect(out.endsWith("…")).toBe(true);
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(21);
  });
});

describe("youTubeId", () => {
  it("extracts the id from watch, youtu.be, embed and shorts URLs", () => {
    expect(youTubeId("https://www.youtube.com/watch?v=abc123")).toBe("abc123");
    expect(youTubeId("https://youtu.be/abc123")).toBe("abc123");
    expect(youTubeId("https://www.youtube.com/embed/abc123")).toBe("abc123");
    expect(youTubeId("https://www.youtube.com/shorts/abc123")).toBe("abc123");
    expect(youTubeId("https://m.youtube.com/watch?v=abc123")).toBe("abc123");
  });

  it("returns null for non-embeddable links, other hosts and junk", () => {
    expect(youTubeId("https://www.youtube.com/results?search_query=squat")).toBeNull();
    expect(youTubeId("https://vimeo.com/12345")).toBeNull();
    expect(youTubeId("not a url")).toBeNull();
    expect(youTubeId(null)).toBeNull();
    expect(youTubeId(undefined)).toBeNull();
  });
});
