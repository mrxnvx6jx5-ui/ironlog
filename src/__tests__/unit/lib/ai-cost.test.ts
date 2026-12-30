import { describe, expect, it } from "vitest";
import { averageCallCostUSD, estimatedProgramCostAUD } from "@/lib/ai-cost";

describe("ai-cost", () => {
  it("averages the raw per-call cost across the two speed presets", () => {
    // Opus:  (26000·5·0.1 + 3000·5 + 8000·25) / 1e6 = 0.228
    // Haiku: (26000·1·0.1 + 3000·1 + 8000·5)  / 1e6 = 0.0456
    // mean = 0.1368
    expect(averageCallCostUSD()).toBeCloseTo(0.1368, 6);
  });

  it("applies a 30% margin, converts to AUD, and rounds UP to a whole dollar", () => {
    // 0.1368 · 1.30 · 1.53 = 0.27215... → ceil → 1
    expect(estimatedProgramCostAUD()).toBe(1);
  });

  it("never shows a sub-dollar or zero cost (round-up floor is A$1)", () => {
    expect(estimatedProgramCostAUD()).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(estimatedProgramCostAUD())).toBe(true);
  });
});
