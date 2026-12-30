/**
 * Program creation Step 3 (docs/program-creation.md): invented data for
 * /dev/generate-preview — the New program screen against stubbed Training
 * preferences, exercise library and generation requests.
 */

export type DevLibraryExercise = {
  id: string; name: string; category: string; muscleGroup: string;
  equipment: string | null; disciplines: string[];
};

function ex(id: string, name: string, category: string, muscleGroup: string, disciplines: string[] = []): DevLibraryExercise {
  return { id, name, category, muscleGroup, equipment: "bodyweight", disciplines };
}

/** Plenty (10+) of qualifying exercises for most types — except Plyometrics,
 *  deliberately left at 3 (below MIN_QUALIFYING_EXERCISES) so the preview
 *  shows the "too few exercises" greyed-out chip without inventing a
 *  separate stubbed state for it. */
export const DEV_LIBRARY: DevLibraryExercise[] = [
  ...Array.from({ length: 10 }, (_, i) => ex(`weights-${i}`, `Weights Move ${i + 1}`, "resistance", "legs")),
  ...Array.from({ length: 10 }, (_, i) => ex(`cardio-${i}`, `Cardio Move ${i + 1}`, "cardio", "full_body")),
  ...Array.from({ length: 10 }, (_, i) => ex(`hiit-${i}`, `Conditioning Move ${i + 1}`, "conditioning", "full_body")),
  ...Array.from({ length: 3 }, (_, i) => ex(`plyo-${i}`, `Plyo Move ${i + 1}`, "plyometric", "legs")),
  ...Array.from({ length: 10 }, (_, i) => ex(`mobility-${i}`, `Mobility Move ${i + 1}`, "mobility", "back")),
  ...Array.from({ length: 10 }, (_, i) => ex(`yoga-${i}`, `Yoga Move ${i + 1}`, "mobility", "back", ["yoga"])),
  ...Array.from({ length: 10 }, (_, i) => ex(`pilates-${i}`, `Pilates Move ${i + 1}`, "mobility", "core", ["pilates"])),
];

export const DEV_PREFERENCES = {
  primaryGoal: "general",
  experienceLevel: "intermediate",
  daysPerWeek: 4,
  sessionLengthMin: 60,
  equipment: "full_gym",
  homeEquipment: [],
  trainingTypes: ["weights", "yoga"],
};

export const DEV_DRAFT_PROGRAM = {
  name: "Strength + Yoga Block",
  description: "A four-week block pairing two lifting days with two yoga sessions.",
  blockWeeks: 4,
  progression: "p",
  gaps: [],
  sessions: [
    {
      name: "Day 1 — Lower body",
      sections: [{
        name: "Main lift", type: "reps", trainingType: "weights",
        exercises: [{ name: "Weights Move 1", sets: 4, reps: "6", restSeconds: 120 }],
      }],
    },
    {
      name: "Day 2 — Morning flow",
      sections: [{
        name: "Yoga flow", type: "reps", trainingType: "yoga",
        exercises: [{ name: "Yoga Move 1", sets: 1, reps: "1", durationSeconds: 60 }],
      }],
    },
    {
      name: "Day 3 — Upper body",
      sections: [{
        name: "Main lift", type: "reps", trainingType: "weights",
        exercises: [{ name: "Weights Move 2", sets: 4, reps: "8", restSeconds: 90 }],
      }],
    },
    {
      name: "Day 4 — Evening flow",
      sections: [{
        name: "Yoga flow", type: "reps", trainingType: "yoga",
        exercises: [{ name: "Yoga Move 2", sets: 1, reps: "1", durationSeconds: 60 }],
      }],
    },
  ],
};
