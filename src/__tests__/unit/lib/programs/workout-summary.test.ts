import { describe, expect, it } from "vitest";
import { buildWorkoutSummary, type SummarySection, type SummaryExercise } from "@/lib/programs/workout-summary";

const ex = (o: Partial<SummaryExercise> & { name: string; sectionId: string | null }): SummaryExercise => ({
  sets: 3, reps: "8", loadTarget: null, ...o,
});

describe("buildWorkoutSummary", () => {
  it("groups exercises under their sections in order, with sets × reps and load", () => {
    const sections: SummarySection[] = [
      { id: "s2", name: "Main set", type: "reps", order: 1 },
      { id: "s1", name: "Warm-up", type: "reps", order: 0 },
    ];
    const exercises: SummaryExercise[] = [
      ex({ name: "Bench Press", sectionId: "s2", sets: 4, reps: "5", loadTarget: 80, order: 0 }),
      ex({ name: "Arm circles", sectionId: "s1", sets: 2, reps: "10", order: 0 }),
      ex({ name: "Overhead Press", sectionId: "s2", sets: 3, reps: "8", order: 1 }),
    ];
    expect(buildWorkoutSummary(sections, exercises)).toBe(
      "Warm-up\n• Arm circles — 2 × 10\n\nMain set\n• Bench Press — 4 × 5 @ 80kg\n• Overhead Press — 3 × 8",
    );
  });

  it("annotates AMRAP and interval section headers with timing", () => {
    const sections: SummarySection[] = [
      { id: "a", name: "Finisher", type: "amrap", timeCapSeconds: 600, order: 0 },
      { id: "b", name: "Conditioning", type: "interval", workSeconds: 30, restSeconds: 15, rounds: 5, order: 1 },
    ];
    const exercises: SummaryExercise[] = [
      ex({ name: "Push-ups", sectionId: "a" }),
      ex({ name: "Burpees", sectionId: "b" }),
    ];
    const out = buildWorkoutSummary(sections, exercises);
    expect(out).toContain("Finisher (AMRAP 10:00)");
    expect(out).toContain("Conditioning (Interval — 30s work / 15s rest / 5 rounds)");
  });

  it("falls back to bare section labels when the timing fields are absent", () => {
    const sections: SummarySection[] = [
      { id: "a", name: "Finisher", type: "amrap", order: 0 },
      { id: "b", name: "Conditioning", type: "interval", order: 1 },
      { id: "c", name: "Arms", type: "superset", order: 2 },
    ];
    const exercises: SummaryExercise[] = [
      ex({ name: "Push-ups", sectionId: "a" }),
      ex({ name: "Burpees", sectionId: "b" }),
      ex({ name: "Curl", sectionId: "c" }),
    ];
    const out = buildWorkoutSummary(sections, exercises);
    expect(out).toContain("Finisher (AMRAP)");
    expect(out).toContain("Conditioning (Interval)");
    expect(out).toContain("Arms (Superset)");
  });

  it("includes only the interval fields that are set", () => {
    const sections: SummarySection[] = [
      { id: "a", name: "A", type: "interval", workSeconds: 40, order: 0 },
      { id: "b", name: "B", type: "interval", restSeconds: 20, rounds: 3, order: 1 },
    ];
    const out = buildWorkoutSummary(sections, [
      ex({ name: "Row", sectionId: "a" }),
      ex({ name: "Ski", sectionId: "b" }),
    ]);
    expect(out).toContain("A (Interval — 40s work)");
    expect(out).toContain("B (Interval — 20s rest / 3 rounds)");
  });

  it("formats AMRAP caps with a padded seconds component", () => {
    const sections: SummarySection[] = [{ id: "a", name: "Finisher", type: "amrap", timeCapSeconds: 545, order: 0 }];
    expect(buildWorkoutSummary(sections, [ex({ name: "Push-ups", sectionId: "a" })])).toContain(
      "Finisher (AMRAP 9:05)",
    );
  });

  it("skips sections that have no exercises", () => {
    const sections: SummarySection[] = [
      { id: "s1", name: "Empty", type: "reps", order: 0 },
      { id: "s2", name: "Main", type: "reps", order: 1 },
    ];
    expect(buildWorkoutSummary(sections, [ex({ name: "Squat", sectionId: "s2" })])).toBe("Main\n• Squat — 3 × 8");
  });

  it("treats an unknown sectionId as unsectioned", () => {
    const sections: SummarySection[] = [{ id: "s1", name: "Main", type: "reps", order: 0 }];
    const exercises: SummaryExercise[] = [
      ex({ name: "Squat", sectionId: "s1" }),
      ex({ name: "Curl", sectionId: "ghost" }),
    ];
    expect(buildWorkoutSummary(sections, exercises)).toBe("Main\n• Squat — 3 × 8\n\nExercises\n• Curl — 3 × 8");
  });

  it("defaults a missing order to 0 when sorting", () => {
    const sections: SummarySection[] = [{ id: "s1", name: "Main", type: "reps", order: 0 }];
    const exercises: SummaryExercise[] = [
      ex({ name: "Second", sectionId: "s1", order: 1 }),
      ex({ name: "First", sectionId: "s1", order: null }),
    ];
    expect(buildWorkoutSummary(sections, exercises)).toBe("Main\n• First — 3 × 8\n• Second — 3 × 8");
  });

  it("puts unsectioned exercises in a trailing Exercises group", () => {
    const sections: SummarySection[] = [{ id: "s1", name: "Main", type: "reps", order: 0 }];
    const exercises: SummaryExercise[] = [
      ex({ name: "Squat", sectionId: "s1", sets: 5, reps: "5" }),
      ex({ name: "Curl", sectionId: null, sets: 3, reps: "12" }),
    ];
    expect(buildWorkoutSummary(sections, exercises)).toBe(
      "Main\n• Squat — 5 × 5\n\nExercises\n• Curl — 3 × 12",
    );
  });

  it("omits the Exercises heading when there are no sections at all", () => {
    const exercises: SummaryExercise[] = [ex({ name: "Squat", sectionId: null, sets: 5, reps: "5" })];
    expect(buildWorkoutSummary([], exercises)).toBe("• Squat — 5 × 5");
  });

  it("returns an empty string for an empty session", () => {
    expect(buildWorkoutSummary([], [])).toBe("");
  });

  it("shows a held movement's duration, not the raw reps placeholder", () => {
    const sections: SummarySection[] = [{ id: "a", name: "Main work", type: "reps", order: 0 }];
    const exercises: SummaryExercise[] = [
      ex({ name: "Plank", sectionId: "a", sets: 3, reps: "1", durationSeconds: 45 }),
    ];
    // Before this fix, a timed exercise printed the un-normalised "3 × 1".
    expect(buildWorkoutSummary(sections, exercises)).toBe("Main work\n• Plank — 3 × 45s");
  });

  it("shows a distance movement's distance, not the raw reps placeholder", () => {
    const sections: SummarySection[] = [{ id: "a", name: "Main work", type: "reps", order: 0 }];
    const exercises: SummaryExercise[] = [
      ex({ name: "Farmer's Carry", sectionId: "a", sets: 4, reps: "1", distanceMeters: 20 }),
    ];
    expect(buildWorkoutSummary(sections, exercises)).toBe("Main work\n• Farmer's Carry — 4 × 20m");
  });
});
