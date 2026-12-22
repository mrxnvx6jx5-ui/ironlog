import { notFound } from "next/navigation";
import { Card } from "@/components/ds";
import { eyebrow, micro } from "@/components/ds/text";
import { ExerciseAnimation } from "@/components/ExerciseAnimation";

/**
 * Exercise overhaul Step 3 Part B item 7 (docs/exercise-overhaul.md): a
 * dev-only preview of 12 exercises spanning different movements, each shown
 * on a normal (light) card and an inverse (dark, Ironbark) card — this app
 * has no dark MODE (RI Digital defines none), but it does have the
 * `inverse` Card tone as a dark section treatment, and ExerciseAnimation
 * deliberately inherits `color` rather than hardcoding it (see that
 * component's own header comment) specifically so it reads correctly on
 * both without any theme-awareness of its own. This page is what proves
 * that actually holds up, not just asserts it.
 *
 * 404s outside development — see src/proxy.ts for the matching public-route
 * carve-out (no auth, no user data).
 */

const EXERCISES: Array<{ slug: string; label: string }> = [
  { slug: "squat", label: "Squat" },
  { slug: "deadlift", label: "Deadlift" },
  { slug: "bench-press", label: "Bench press" },
  { slug: "overhead-press", label: "Overhead press" },
  { slug: "barbell-row", label: "Row" },
  { slug: "pull-up", label: "Pull-up" },
  { slug: "forward-lunge", label: "Lunge" },
  { slug: "bicep-curl", label: "Curl" },
  { slug: "push-up", label: "Push-up" },
  { slug: "plank", label: "Plank" },
  { slug: "lateral-raise", label: "Lateral raise" },
  { slug: "hip-thrust", label: "Hip thrust" },
];

function ExerciseGrid({ tone }: { tone: "default" | "inverse" }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
      {EXERCISES.map((ex) => (
        <Card key={ex.slug} tone={tone} padding="12px">
          <ExerciseAnimation slug={ex.slug} size={140} />
          <p style={{ ...micro, marginTop: "6px", textAlign: "center", color: tone === "inverse" ? "var(--color-text-inverse-muted)" : undefined }}>
            {ex.label}
          </p>
        </Card>
      ))}
    </div>
  );
}

export default function ExerciseAnimationsPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-page)", padding: "24px" }}>
      <p style={{ ...eyebrow, marginBottom: "4px" }}>DEV ONLY — EXERCISE OVERHAUL STEP 3</p>
      <h1 style={{ fontFamily: "var(--font-display)", fontSize: "28px", color: "var(--color-text-primary)", margin: "0 0 20px" }}>
        Exercise animation preview
      </h1>

      <section style={{ marginBottom: "40px" }}>
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: "18px", color: "var(--color-text-primary)", margin: "0 0 10px" }}>
          Light (default Card)
        </h2>
        <ExerciseGrid tone="default" />
      </section>

      <section
        style={{
          background: "var(--color-bg-inverse)",
          borderRadius: "var(--radius-lg)",
          padding: "20px",
        }}
      >
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: "18px", color: "var(--color-text-inverse)", margin: "0 0 10px" }}>
          Inverse (dark Ironbark section treatment)
        </h2>
        <ExerciseGrid tone="inverse" />
      </section>
    </div>
  );
}
