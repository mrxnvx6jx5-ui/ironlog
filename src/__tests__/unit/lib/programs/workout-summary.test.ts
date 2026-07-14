import { describe, expect, it } from "vitest";
import { buildWorkoutSummary, type SummarySection, type SummaryExercise } from "@/lib/programs/workout-summary";

const ex = (o: Partial<SummaryExercise> & { name: string; sectionId: string | null }): SummaryExercise => ({
  sets: 3, reps: "8", loadTarget: null, ...o,
});

describe("buildWorkoutSummary", () => {
  it("groups exercises under their sections in order, with sets×reps and load", () => {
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
      "Warm-up\n• Arm circles — 2×10\n\nMain set\n• Bench Press — 4×5 @ 80kg\n• Overhead Press — 3×8",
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

  it("puts unsectioned exercises in a trailing Exercises group", () => {
    const sections: SummarySection[] = [{ id: "s1", name: "Main", type: "reps", order: 0 }];
    const exercises: SummaryExercise[] = [
      ex({ name: "Squat", sectionId: "s1", sets: 5, reps: "5" }),
      ex({ name: "Curl", sectionId: null, sets: 3, reps: "12" }),
    ];
    expect(buildWorkoutSummary(sections, exercises)).toBe(
      "Main\n• Squat — 5×5\n\nExercises\n• Curl — 3×12",
    );
  });

  it("omits the Exercises heading when there are no sections at all", () => {
    const exercises: SummaryExercise[] = [ex({ name: "Squat", sectionId: null, sets: 5, reps: "5" })];
    expect(buildWorkoutSummary([], exercises)).toBe("• Squat — 5×5");
  });

  it("returns an empty string for an empty session", () => {
    expect(buildWorkoutSummary([], [])).toBe("");
  });
});
