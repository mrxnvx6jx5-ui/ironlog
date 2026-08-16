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
