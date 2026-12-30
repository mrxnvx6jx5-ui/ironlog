import { describe, expect, it } from "vitest";
import { usualTypesLabel } from "@/lib/coaching/usual-types";

describe("usualTypesLabel", () => {
  it("falls back to 'Weights (default)' when nothing is saved", () => {
    expect(usualTypesLabel(null)).toBe("Weights (default)");
    expect(usualTypesLabel(undefined)).toBe("Weights (default)");
    expect(usualTypesLabel([])).toBe("Weights (default)");
  });

  it("maps stored ids to their training-types.ts labels", () => {
    expect(usualTypesLabel(["weights", "yoga"])).toBe("Weights, Yoga");
    expect(usualTypesLabel(["hiit"])).toBe("HIIT");
  });
});
