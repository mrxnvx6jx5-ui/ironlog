"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Link, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow, muted, pageTitle, sectionEyebrow } from "@/components/ds/text";
import type { MethodologySection } from "@/lib/coaching/methodology";
import { isPrimaryAthlete } from "@/lib/coaching/primary-athlete";
import { usualTypesLabel } from "@/lib/coaching/usual-types";

type Athlete = {
  userId: string;
  email: string | null;
  sex: string | null;
  ageYears: number | null;
  ageBand: string;
  deloadCadence: string;
  daysPerWeek: number | null;
  sessionLengthMin: number | null;
  equipment: string | null;
  experienceLevel: string | null;
  primaryGoal: string | null;
  trainingTypes: string[] | null;
  hasInjuries: boolean;
  hasHealthConditions: boolean;
  hasStandingBrief: boolean;
};

/**
 * The coaching skill, as the model actually receives it, plus how it resolves
 * per athlete. The sections come from the same constant the generator
 * interpolates — this is not a summary maintained beside the prompt.
 */
export default function AdminCoachingPage() {
  const router = useRouter();
  const [sections, setSections] = useState<MethodologySection[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/coaching")
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setError(d.error || `Failed to load (${res.status})`);
          return null;
        }
        return res.json();
      })
      .then((d) => {
        if (d) { setSections(d.sections ?? []); setAthletes(d.athletes ?? []); }
        setLoading(false);
      })
      .catch(() => { setError("Failed to load"); setLoading(false); });
  }, []);

  return (
    <div style={{ maxWidth: "860px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
        <Button variant="outline" size="sm" onClick={() => router.push("/admin")}>Back</Button>
        <Link href="/admin/library" arrow style={{ fontSize: "var(--text-label-size)" }}>Exercise library</Link>
      </div>

      <h1 style={pageTitle}>AI coaching</h1>
      <p style={{ ...muted, marginBottom: "var(--space-4)" }}>
        The methodology sent to the model on every generation, and how it resolves for each athlete.
      </p>

      {error && <Notice tone="danger">{error}</Notice>}

      {loading ? (
        <p style={muted}>Loading…</p>
      ) : (
        <>
          {/* Per-athlete register */}
          <div style={sectionEyebrow}>ATHLETES ({athletes.length})</div>
          <p style={{ ...muted, marginBottom: "var(--space-2)" }}>
            The same rules produce different programs per athlete. Age band and constraints are
            what move them most.
          </p>
          {athletes.map((a) => (
            <button
              key={a.userId}
              type="button"
              onClick={() =>
                router.push(
                  // The primary athlete has a fixed address; everyone else is
                  // reached by id.
                  isPrimaryAthlete(a.email)
                    ? "/admin/coaching/hamish"
                    : `/admin/coaching/${encodeURIComponent(a.userId)}`,
                )
              }
              style={{
                display: "block", width: "100%", textAlign: "left", cursor: "pointer",
                background: "var(--color-bg-page)", border: "var(--border-hairline)",
                borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-card)",
                padding: "var(--space-3)", marginBottom: "var(--space-2)",
                font: "inherit", transition: "var(--transition-colors)",
              }}
            >
              <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-primary)" }}>
                  {a.email ?? a.userId}
                </span>
                {a.hasInjuries && <Tag tone="sunburn" size="sm">Injuries</Tag>}
                {a.hasHealthConditions && <Tag tone="sunburn" size="sm">Health</Tag>}
                {a.hasStandingBrief && <Tag tone="gumleaf" size="sm">Standing brief</Tag>}
                {isPrimaryAthlete(a.email) && <Tag tone="ochre" size="sm">Primary</Tag>}
              </div>
              <div style={{ ...eyebrow, marginTop: "4px" }}>
                {[
                  a.sex ?? "sex not stated",
                  `AGE ${a.ageBand}`,
                  `DELOAD ${a.deloadCadence}`,
                  a.daysPerWeek ? `${a.daysPerWeek} SESSIONS/WK × ${a.sessionLengthMin ?? "?"}MIN` : null,
                  a.equipment ?? null,
                  a.experienceLevel ?? null,
                ].filter(Boolean).join(" · ").toUpperCase()}
              </div>
              {/* docs/admin-ui.md: usual exercise types — what resolveTrainingTypes
                  (src/app/api/ai/route.ts) actually falls back to for this
                  athlete when a program doesn't override it. */}
              <div style={{ ...eyebrow, marginTop: "2px" }}>
                USUAL TYPES: {usualTypesLabel(a.trainingTypes).toUpperCase()}
              </div>
            </button>
          ))}

          {/* The methodology itself */}
          <div style={{ ...sectionEyebrow, margin: "var(--space-5) 0 var(--space-2)" }}>
            METHODOLOGY ({sections.length} SECTIONS)
          </div>
          <p style={{ ...muted, marginBottom: "var(--space-2)" }}>
            Read from the same constant the generator interpolates, so this is what the model was
            told — not a summary kept alongside it.
          </p>
          {sections.map((s) => {
            const isOpen = open === s.title;
            return (
              <Card key={s.title} style={{ marginBottom: "var(--space-2)" }}>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : s.title)}
                  aria-expanded={isOpen}
                  style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    width: "100%", background: "transparent", border: "none", padding: 0,
                    cursor: "pointer", font: "inherit", textAlign: "left",
                  }}
                >
                  <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--color-text-primary)" }}>
                    {s.title}
                  </span>
                  <span style={eyebrow}>{isOpen ? "HIDE" : "SHOW"}</span>
                </button>
                {isOpen && (
                  <pre
                    style={{
                      margin: "var(--space-2) 0 0", whiteSpace: "pre-wrap", wordBreak: "break-word",
                      fontFamily: "var(--font-mono)", fontSize: "12px", lineHeight: 1.6,
                      color: "var(--color-text-secondary)",
                    }}
                  >
                    {s.body}
                  </pre>
                )}
              </Card>
            );
          })}
        </>
      )}
    </div>
  );
}
