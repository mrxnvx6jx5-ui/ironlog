import { notFound } from "next/navigation";
import { Card } from "@/components/ds";
import { eyebrow, micro } from "@/components/ds/text";
import {
  ExerciseAnimation,
  type ExerciseAnimationBody,
  type ExerciseAnimationPattern,
  type ExerciseAnimationProp,
} from "@/components/ExerciseAnimation";

/**
 * Exercise overhaul Step 3 (docs/exercise-overhaul.md) item 5: a dev-only
 * preview of every pattern, both bodies, and each prop relevant to it.
 * 404s outside development — see src/proxy.ts for the matching middleware
 * carve-out (this needs no auth; it reads no user data).
 */

const PATTERN_LABELS: Record<ExerciseAnimationPattern, string> = {
  squat: "Squat",
  hinge: "Hip hinge (deadlift)",
  vertical_press: "Vertical press (overhead press)",
};

const RELEVANT_PROPS: Record<ExerciseAnimationPattern, ExerciseAnimationProp[]> = {
  squat: ["none", "barbell", "dumbbell", "kettlebell"],
  hinge: ["none", "barbell", "dumbbell", "kettlebell"],
  vertical_press: ["none", "barbell", "dumbbell"],
};

const BODIES: ExerciseAnimationBody[] = ["male", "female"];

export default function ExerciseAnimationsPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-page)", padding: "var(--space-4, 24px)" }}>
      <p style={{ ...eyebrow, marginBottom: "4px" }}>DEV ONLY — EXERCISE OVERHAUL STEP 3</p>
      <h1 style={{ fontFamily: "var(--font-display)", fontSize: "28px", color: "var(--color-text-primary)", margin: "0 0 20px" }}>
        Exercise animation preview
      </h1>

      {(Object.keys(PATTERN_LABELS) as ExerciseAnimationPattern[]).map((pattern) => (
        <section key={pattern} style={{ marginBottom: "32px" }}>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: "18px", color: "var(--color-text-primary)", margin: "0 0 10px" }}>
            {PATTERN_LABELS[pattern]}
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
            {BODIES.map((bodyType) =>
              RELEVANT_PROPS[pattern].map((prop) => (
                <Card key={`${pattern}-${bodyType}-${prop}`} tone="surface" padding="12px">
                  <ExerciseAnimation pattern={pattern} body={bodyType} prop={prop} size={140} />
                  <p style={{ ...micro, marginTop: "6px", textAlign: "center" }}>
                    {bodyType} · {prop}
                  </p>
                </Card>
              )),
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
