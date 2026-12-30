import { describe, expect, it } from "vitest";
import { COACHING_METHODOLOGY, methodologySections } from "@/lib/coaching/methodology";

/**
 * The prompt is the product here. These assert the rules an athlete's programs
 * depend on are actually present and reach the model, since a section silently
 * dropped during an edit would be invisible until a block came back wrong.
 */
describe("COACHING_METHODOLOGY", () => {
  it("carries every rule the app depends on", () => {
    for (const heading of [
      "TRAINING TYPES AND SESSION COUNT",
      "TAILOR TO PREFERENCES",
      "SEX-SPECIFIC PROGRAMMING",
      "AGE-SPECIFIC PROGRAMMING",
      "IMPROVEMENT TARGETS",
      "NEAR-PR WORK AND MANDATORY DELOAD",
      "MUSCLE-GROUP FREQUENCY",
      "KEY LIFTS",
      "VOLUME UNDER A TIME CAP",
      "CONDITIONING",
      "SESSION STRUCTURE",
      // WEEK FOCUS deliberately absent: it lives in the route's output-contract
      // tail alongside the library catalogue, not in the methodology constant.
    ]) {
      expect(COACHING_METHODOLOGY, `${heading} missing from the prompt`).toContain(heading);
    }
  });

  it("tells the model to convert bodyweight-relative targets to kilos", () => {
    // "110% bodyweight for 8" is meaningless to the model without this.
    expect(COACHING_METHODOLOGY).toMatch(/bodyweightKg/);
    expect(COACHING_METHODOLOGY).toMatch(/improvementFocus/);
  });

  it("keeps targets subordinate to injuries and the deload rules", () => {
    expect(COACHING_METHODOLOGY).toMatch(/Targets NEVER override/i);
  });

  it("has no unresolved template interpolation", () => {
    // The catalogue and output contract are appended by the route; anything
    // interpolated here would reach the model as literal "${…}".
    expect(COACHING_METHODOLOGY).not.toContain("${");
  });

  it("gates HIIT/Cardio on the chosen training types, not trainingQualities or primaryGoal alone", () => {
    expect(COACHING_METHODOLOGY).toMatch(/if and only if HIIT or Cardio is among the chosen training types/i);
  });

  it("tells non-lifting types to progress by time, difficulty or density, never a kilogram figure", () => {
    expect(COACHING_METHODOLOGY).toMatch(/time \(longer hold.*difficulty.*density/i);
    expect(COACHING_METHODOLOGY).toMatch(/NEVER invent a kilogram figure/);
  });

  it("gives every non-lifting type its own session shape", () => {
    for (const marker of ["YOGA / PILATES / MOBILITY sections", "CARDIO sections", "HIIT sections"]) {
      expect(COACHING_METHODOLOGY, `${marker} missing`).toContain(marker);
    }
  });

  it("scopes lifting-only rules to weights sessions", () => {
    for (const marker of [
      "WEEKLY VOLUME (WEIGHTS sessions only",
      "MUSCLE-GROUP FREQUENCY (WEIGHTS sessions only",
      "NEAR-PR WORK AND MANDATORY DELOAD (WEIGHTS sessions only",
    ]) {
      expect(COACHING_METHODOLOGY, `${marker} missing`).toContain(marker);
    }
  });

  it("sends exactly one session count and one type list, not daysPerWeek", () => {
    expect(COACHING_METHODOLOGY).toMatch(/Generate EXACTLY sessionsPerWeek sessions/);
    expect(COACHING_METHODOLOGY).toMatch(/ignore preferences\.daysPerWeek/);
  });
});

describe("methodologySections", () => {
  it("splits into headed sections with an unheaded role preamble", () => {
    const sections = methodologySections();
    expect(sections.length).toBeGreaterThan(10);
    expect(sections[0].title).toBe("Role");
    expect(sections.every((s) => s.body.trim().length > 0)).toBe(true);
  });

  it("loses no content — every section body appears in the source", () => {
    for (const s of methodologySections()) {
      expect(COACHING_METHODOLOGY).toContain(s.body.split("\n")[0].trim().slice(0, 40));
    }
  });

  it("exposes the improvement targets section to the admin screen", () => {
    const titles = methodologySections().map((s) => s.title);
    expect(titles).toContain("IMPROVEMENT TARGETS");
  });
});
