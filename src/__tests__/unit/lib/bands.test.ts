import { describe, expect, it } from "vitest";
import { ageBand, deloadCadence } from "@/lib/coaching/bands";

/**
 * The boundaries are the whole point: an athlete a year either side of 50 gets
 * a materially different block, so each edge is asserted rather than sampled.
 */
describe("ageBand", () => {
  it("places each boundary on the correct side", () => {
    expect(ageBand(17)).toBe("under 18");
    expect(ageBand(18)).toBe("18–34");
    expect(ageBand(34)).toBe("18–34");
    expect(ageBand(35)).toBe("35–49");
    expect(ageBand(49)).toBe("35–49");
    expect(ageBand(50)).toBe("50–64");
    expect(ageBand(64)).toBe("50–64");
    expect(ageBand(65)).toBe("65+");
  });

  it("says so rather than guessing when age is unknown", () => {
    for (const v of [null, undefined, NaN]) expect(ageBand(v)).toBe("not stated");
  });
});

describe("deloadCadence", () => {
  it("tightens with age, per the methodology", () => {
    expect(deloadCadence(28)).toBe("every 4–6 weeks");
    expect(deloadCadence(48)).toBe("every 4–5 weeks");
    expect(deloadCadence(55)).toBe("every 3–4 weeks");
  });

  it("returns a rule, not a cadence, where maximal work is barred", () => {
    expect(deloadCadence(16)).toBe("submaximal only");
    expect(deloadCadence(70)).toBe("no maximal testing");
  });

  it("falls back for an unknown age", () => {
    expect(deloadCadence(null)).toBe("general adult");
  });
});
