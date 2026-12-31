import type { MalvernFcContent } from "@/lib/malvern-fc";
import type { MalvernFcRulesConfig } from "@/lib/malvern-fc-rules";

/** docs/admin-ui.md Step 3: invented session content for the Malvern FC dev preview. */
export const DEV_MALVERN_FC: MalvernFcContent = {
  weekLabel: "Week of 4 Jan",
  notes: "Bring a towel — the hall gets warm.",
  sections: [
    {
      name: "Warm-up",
      exercises: [
        { name: "Jumping jacks", sets: "2", reps: "30s", notes: "Keep it light" },
      ],
    },
    {
      name: "Main circuit",
      exercises: [
        { name: "Kettlebell swing", sets: "4", reps: "12", notes: "" },
        { name: "Box step-up", sets: "4", reps: "10 each side", notes: "Use the low box" },
      ],
    },
  ],
  updatedAt: "2026-12-30T00:00:00.000Z",
};

export const DEV_MALVERN_FC_RULES: MalvernFcRulesConfig = {
  session: { durationMinMinutes: 40, durationMaxMinutes: 50, athletesMin: 2, athletesMax: 4, ageRange: "35-55" },
  equipment: [
    { id: "rack", name: "Squat rack", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
    { id: "kettlebells", name: "Kettlebells", quantity: 6, singleUser: false, requiresRack: false, requires: [], notes: "8-24kg" },
  ],
  athleteContext: "A mixed-ability group training together once a week.",
  programmingPrinciples: "- Keep it simple.\n- Favour compound movements.",
  repeatWindowWeeks: 4,
  model: "claude-opus-5",
  maxTurns: 30,
};

export const DEV_MALVERN_FC_VERSIONS = [
  { version: 2, createdAt: "2026-12-20T00:00:00.000Z", createdBy: "admin@example.com" },
  { version: 1, createdAt: "2026-11-01T00:00:00.000Z", createdBy: "admin@example.com" },
];
