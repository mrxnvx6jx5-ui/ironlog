"use client";

import { useRouter } from "next/navigation";
import { Button, Card, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import AdminHeader from "@/components/app/admin/AdminHeader";
import { eyebrow, muted, pageTitle, sectionEyebrow } from "@/components/ds/text";
import Stat from "@/components/app/Stat";
import type { WeekFocus } from "@/lib/programs/week-focus";
import { usualTypesLabel } from "@/lib/coaching/usual-types";

export type Payload = {
  userId: string;
  email: string | null;
  hasPreferences: boolean;
  resolved: Record<string, unknown>;
  overrides: Record<string, string | string[] | null>;
  blocks: Array<{ id: string; name: string; isActive: boolean; weeks: WeekFocus[] }>;
};

const OVERRIDE_LABELS: Array<[keyof Payload["overrides"] & string, string, boolean]> = [
  ["injuries", "Current injuries", true],
  ["healthConditions", "Health conditions", true],
  // Superseded by avoidedExerciseNames below — kept visible so a pre-picker
  // free-text answer doesn't just disappear from this screen.
  ["avoidedExercises", "Avoided exercises (free text, legacy)", true],
  ["avoidedExerciseNames", "Avoided exercises", true],
  ["pastInjuries", "Past injuries", false],
  ["preferredExercises", "Standing brief / preferred", false],
  ["constraints", "Other constraints", false],
];

function hasValue(v: string | string[] | null | undefined): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return !!v?.trim();
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  return String(v);
}


/**
 * How the coaching methodology resolves for one athlete.
 *
 * Presentational: the caller fetches, so the dynamic route and the fixed
 * primary-athlete route render exactly the same screen rather than two that
 * drift apart. The all-users screen shows the rules; this shows what they come
 * out as for a given person. Injury and health text is shown in full here, unlike the
 * register — those fields override every other rule in the methodology, so
 * checking the coach's behaviour means seeing what it is working around.
 */
export default function AthleteCoaching({
  data, loading, error, heading, subheading,
}: {
  data: Payload | null;
  loading: boolean;
  error: string | null;
  heading: string;
  subheading?: string;
}) {
  const router = useRouter();

  const r = data?.resolved ?? {};
  const activeOverrides = OVERRIDE_LABELS.filter(([k]) => hasValue(data?.overrides?.[k]));

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AdminHeader />
      <div style={{ maxWidth: "860px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
      <div style={{ marginBottom: "var(--space-2)" }}>
        <Button variant="outline" size="sm" onClick={() => router.push("/admin/coaching")}>Back</Button>
      </div>

      {/* `heading` is an athlete's email — unbroken and long enough to push
          the page wider than 320px without this (docs/admin-ui.md: "no
          horizontal page scroll at 320px"). */}
      <h1 style={{ ...pageTitle, wordBreak: "break-word" }}>{heading}</h1>
      <p style={{ ...muted, marginBottom: "var(--space-4)" }}>
        {subheading ?? "How the coaching methodology resolves for this athlete."}
      </p>

      {error && <Notice tone="danger">{error}</Notice>}

      {loading ? (
        <p style={muted}>Loading…</p>
      ) : !data?.hasPreferences ? (
        <Card>
          <p style={muted}>
            This athlete has no stored preferences, so the coach programs them as a general adult
            and avoids maximal testing.
          </p>
        </Card>
      ) : (
        <>
          {/* The dials the methodology turns */}
          <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-2)" }}>
            <Stat boxed label="Age band" value={show(r.ageBand)} />
            <Stat boxed label="Deload cadence" value={show(r.deloadCadence)} />
            <Stat boxed label="Sex rules" value={show(r.sex)} />
            <Stat boxed label="Sessions per week" value={r.daysPerWeek ? `${r.daysPerWeek} × ${show(r.sessionLengthMin)}min` : "—"} />
            <Stat boxed label="Usual exercise types" value={usualTypesLabel(r.trainingTypes)} />
          </div>
          <p style={{ ...muted, marginBottom: "var(--space-4)" }}>
            An athlete can change both the session count and the exercise types for a single program — these are just their usual settings.
          </p>

          {/* Overrides first: these outrank everything else in the prompt. */}
          <div style={sectionEyebrow}>OVERRIDES</div>
          <p style={{ ...muted, marginBottom: "var(--space-2)" }}>
            These outrank every default in the methodology. Current injuries and health conditions
            are absolute — the coach substitutes rather than programs around them.
          </p>
          {activeOverrides.length === 0 ? (
            <Card><p style={muted}>No injuries, conditions or constraints recorded.</p></Card>
          ) : (
            activeOverrides.map(([key, label, absolute]) => (
              <Card key={key} style={{ marginBottom: "var(--space-2)" }}>
                <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--color-text-primary)" }}>{label}</span>
                  {absolute && <Tag tone="sunburn" size="sm">Absolute</Tag>}
                </div>
                <p style={{ ...muted, margin: "var(--space-1) 0 0" }}>{show(data.overrides[key])}</p>
              </Card>
            ))
          )}

          {/* The athlete's own stated goals — what they judge a block by. */}
          {typeof r.improvementFocus === "string" && r.improvementFocus.trim() && (
            <>
              <div style={{ ...sectionEyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>IMPROVEMENT TARGETS</div>
              <Card>
                <p style={{ ...muted, margin: 0, lineHeight: 1.6 }}>{r.improvementFocus as string}</p>
              </Card>
            </>
          )}

          {/* Everything else the prompt is given */}
          <div style={{ ...sectionEyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>PROMPT INPUTS</div>
          <Card>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, auto) 1fr", gap: "var(--space-1) var(--space-3)" }}>
              {[
                ["Primary goal", r.primaryGoal], ["Experience", r.experienceLevel],
                ["Equipment", r.equipment], ["Home equipment", r.homeEquipment],
                ["Rep range style", r.repRangeStyle], ["Focus muscles", r.focusMuscleGroups],
                ["Qualities", r.trainingQualities], ["Bodyweight", r.bodyweightKg ? `${r.bodyweightKg}kg` : null],
                ["Core lifts", r.coreLifts],
              ].map(([label, value]) => (
                <div key={String(label)} style={{ display: "contents" }}>
                  <span style={eyebrow}>{String(label).toUpperCase()}</span>
                  <span style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)" }}>{show(value)}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Live blocks and their week plan */}
          <div style={{ ...sectionEyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>LIVE BLOCKS</div>
          {data.blocks.length === 0 ? (
            <Card><p style={muted}>No live block.</p></Card>
          ) : (
            data.blocks.map((b) => (
              <Card key={b.id} style={{ marginBottom: "var(--space-2)" }}>
                <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-primary)" }}>{b.name}</span>
                  {b.isActive && <Tag tone="eucalypt" size="sm">Active</Tag>}
                </div>
                {b.weeks.length === 0 ? (
                  <p style={{ ...muted, margin: "var(--space-2) 0 0" }}>No week plan could be read for this block.</p>
                ) : (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "var(--space-2)" }}>
                    {b.weeks.map((w) => (
                      <Tag key={w.week} tone={w.label === "Deload" ? "eucalypt" : "neutral"} size="sm">
                        W{w.week} {w.label}
                      </Tag>
                    ))}
                  </div>
                )}
              </Card>
            ))
          )}
        </>
      )}
      </div>
    </div>
  );
}
