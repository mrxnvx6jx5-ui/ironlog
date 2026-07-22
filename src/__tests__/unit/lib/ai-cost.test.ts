import { describe, expect, it } from "vitest";
import { averageCallCostUSD, estimatedProgramCostAUD } from "@/lib/ai-cost";

describe("ai-cost", () => {
  it("averages the raw per-call cost across the two speed presets", () => {
    // Opus: (22000·5·0.1 + 3000·5 + 8000·25) / 1e6 = 0.226
    // Sonnet: (22000·2·0.1 + 3000·2 + 8000·10) / 1e6 = 0.0904
    // mean = 0.1582
    expect(averageCallCostUSD()).toBeCloseTo(0.1582, 6);
  });

  it("applies a 30% margin, converts to AUD, and rounds UP to a whole dollar", () => {
    // 0.1582 · 1.30 · 1.53 = 0.3147 → ceil → 1
    expect(estimatedProgramCostAUD()).toBe(1);
  });

  it("never shows a sub-dollar or zero cost (round-up floor is A$1)", () => {
    expect(estimatedProgramCostAUD()).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(estimatedProgramCostAUD())).toBe(true);
  });
});
