import { describe, expect, it } from "vitest";
import { malvernFcRulesConfigSchema } from "@/lib/malvern-fc-rules";

function config(over: Partial<Parameters<typeof malvernFcRulesConfigSchema.parse>[0]> = {}) {
  return {
    session: { durationMinMinutes: 40, durationMaxMinutes: 50, athletesMin: 2, athletesMax: 4, ageRange: "35-50" },
    equipment: [
      { id: "rack", name: "Rack", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
      { id: "barbell", name: "Barbell", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
    ],
    athleteContext: "A group.",
    programmingPrinciples: "- Keep it simple.",
    repeatWindowWeeks: 4,
    model: "claude-opus-5",
    maxTurns: 30,
    ...over,
  };
}

describe("malvernFcRulesConfigSchema", () => {
  it("accepts a well-formed config", () => {
    expect(malvernFcRulesConfigSchema.safeParse(config()).success).toBe(true);
  });

  it("rejects an equipment row that requires an unknown id", () => {
    const result = malvernFcRulesConfigSchema.safeParse(
      config({
        equipment: [
          { id: "landmine", name: "Landmine", quantity: 1, singleUser: true, requiresRack: false, requires: ["ghost"], notes: "" },
        ],
      }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain('Unknown equipment id "ghost"');
    }
  });

  it("accepts a requires reference to a real equipment id", () => {
    const result = malvernFcRulesConfigSchema.safeParse(
      config({
        equipment: [
          { id: "barbell", name: "Barbell", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
          { id: "landmine", name: "Landmine", quantity: 1, singleUser: true, requiresRack: false, requires: ["barbell"], notes: "" },
        ],
      }),
    );
    expect(result.success).toBe(true);
  });

  it("rejects duplicate equipment ids", () => {
    const result = malvernFcRulesConfigSchema.safeParse(
      config({
        equipment: [
          { id: "rack", name: "Rack", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
          { id: "rack", name: "Rack again", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
        ],
      }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain('Duplicate equipment id "rack"');
    }
  });

  it("rejects maxTurns or repeatWindowWeeks out of range", () => {
    expect(malvernFcRulesConfigSchema.safeParse(config({ maxTurns: 0 })).success).toBe(false);
    expect(malvernFcRulesConfigSchema.safeParse(config({ repeatWindowWeeks: 0 })).success).toBe(false);
  });
});
