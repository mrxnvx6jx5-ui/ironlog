"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import { muted, sectionEyebrow } from "@/components/ds/text";
import Stat from "@/components/app/Stat";
import ProgressionComparisonChart from "@/components/app/ProgressionComparisonChart";
import { formatTrainingTime } from "@/lib/programs/program-summary";
import type { ComparisonWeek, TrackingVerdict } from "@/lib/programs/progression-actual";

/**
 * The block-complete screen — reached from the workout summary page once the
 * last session on a program's calendar is logged (see
 * api/workouts/[id]/summary's `program.isFinalWorkout`), or by navigating
 * here directly for any program that's run its course.
 *
 * Combines two existing, independent reads rather than inventing a third
 * route for data both already have: /api/programs/[id]/summary (totals, new
 * PBs, how it felt) and the new /api/programs/[id]/progression-actual
 * (planned vs actually-logged load, per lift, per week) — see that route's
 * own doc-comment for why the comparison isn't folded into either of the
 * routes it sits on top of.
 */

type Totals = {
  sessionsTrained: number;
  totalSets: number;
  totalVolume: number;
  totalDurationSeconds: number;
  distinctExercises: number;
};
type NewPB = { exerciseName: string; priorBest1RM: number; blockBest1RM: number; blockHeaviestLoad: number };
type Feedback = {
  count: number;
  avgEnergy: number | null;
  avgSleep: number | null;
  avgSoreness: number | null;
  avgMotivation: number | null;
  avgDifficulty: number | null;
};
type SummaryPayload = {
  id: string;
  name: string;
  goal: string | null;
  completedAt: string | null;
  totals: Totals;
  newPBs: NewPB[];
  feedback: Feedback | null;
};
type ProgressionExercise = { name: string; weeks: ComparisonWeek[]; verdict: TrackingVerdict };
type ProgressionPayload = { exercises: ProgressionExercise[] };

const FEEDBACK_FIELDS: Array<[keyof Feedback, string]> = [
  ["avgEnergy", "Energy"],
  ["avgSleep", "Sleep"],
  ["avgSoreness", "Soreness"],
  ["avgMotivation", "Motivation"],
  ["avgDifficulty", "Difficulty"],
];

export default function ProgramCompletePage() {
  const router = useRouter();
  const params = useParams();
  const id = decodeURIComponent(String(params.id ?? ""));

  const [summary, setSummary] = useState<SummaryPayload | null>(null);
  const [progression, setProgression] = useState<ProgressionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
    Promise.all([
      fetch(`/api/programs/${encodeURIComponent(id)}/summary?tz=${tz}`),
      fetch(`/api/programs/${encodeURIComponent(id)}/progression-actual?tz=${tz}`),
    ])
      .then(async ([summaryRes, progressionRes]) => {
        if (summaryRes.status === 401) { router.push("/login"); return; }
        if (!summaryRes.ok) {
          const d = await summaryRes.json().catch(() => ({}));
          setError(d.error || "Could not load this program.");
          return;
        }
        setSummary(await summaryRes.json());
        setProgression(progressionRes.ok ? await progressionRes.json() : { exercises: [] });
      })
      .catch(() => setError("Could not load this program."))
      .finally(() => setLoading(false));
  }, [id, router]);

  async function markComplete() {
    setMarking(true);
    const res = await fetch(`/api/programs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "complete" }),
    });
    if (res.ok) setSummary((s) => (s ? { ...s, completedAt: new Date().toISOString() } : s));
    setMarking(false);
  }

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "680px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>

        {loading ? (
          <p style={{ ...muted, marginTop: "var(--space-3)" }}>Loading…</p>
        ) : error || !summary ? (
          <Card style={{ marginTop: "var(--space-3)" }}>
            <p style={muted}>{error ?? "Could not load this program."}</p>
          </Card>
        ) : (
          <>
            {/* The one celebratory moment in the system — colour and scale do
                the work an icon or an entrance animation would elsewhere;
                this design system allows neither. */}
            <div style={{ marginTop: "var(--space-3)" }}>
              <Tag tone="success">Block complete</Tag>
            </div>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: 700, color: "var(--color-text-primary)", margin: "var(--space-1) 0 0" }}>
              {summary.name}
            </h1>
            {summary.goal && <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", margin: "6px 0 0" }}>{summary.goal}</p>}

            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", margin: "var(--space-4) 0" }}>
              <Stat boxed label="Sessions trained" value={String(summary.totals.sessionsTrained)} />
              <Stat boxed label="Total volume" value={`${summary.totals.totalVolume.toLocaleString()}kg`} />
              <Stat boxed label="Total sets" value={String(summary.totals.totalSets)} />
              <Stat boxed label="Time trained" value={formatTrainingTime(summary.totals.totalDurationSeconds)} />
              <Stat boxed label="New bests" value={String(summary.newPBs.length)} />
            </div>

            {progression && progression.exercises.length > 0 && (
              <>
                <div style={sectionEyebrow}>HOW IT TRACKED AGAINST THE PLAN</div>
                {progression.exercises.map((ex) => (
                  <Card key={ex.name} tone="surface" padding="var(--space-3)" style={{ marginBottom: "var(--gap-inline)" }}>
                    <h2 style={{ fontFamily: "var(--font-display)", fontSize: "20px", fontWeight: 700, color: "var(--color-text-primary)", marginBottom: "var(--space-2)" }}>
                      {ex.name}
                    </h2>
                    <ProgressionComparisonChart weeks={ex.weeks} verdict={ex.verdict} />
                  </Card>
                ))}
              </>
            )}

            {summary.newPBs.length > 0 && (
              <>
                <div style={sectionEyebrow}>NEW BESTS THIS BLOCK</div>
                {summary.newPBs.map((pb) => (
                  <Card key={pb.exerciseName} style={{ marginBottom: "var(--space-2)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <Tag tone="ochre" size="sm">PB</Tag>
                        <button
                          type="button"
                          onClick={() => router.push(`/history/exercise/${encodeURIComponent(pb.exerciseName)}`)}
                          style={{ background: "transparent", border: "none", color: "var(--color-text-link)", fontFamily: "var(--font-body)", fontWeight: 600, fontSize: "15px", cursor: "pointer", padding: 0 }}
                        >
                          {pb.exerciseName} →
                        </button>
                      </div>
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", fontVariantNumeric: "tabular-nums" }}>
                        {pb.blockHeaviestLoad}kg
                      </span>
                    </div>
                    <div style={{ ...muted, marginTop: "var(--space-1)" }}>
                      {pb.priorBest1RM > 0
                        ? `Estimated 1RM up to ${pb.blockBest1RM}kg, from ${pb.priorBest1RM}kg before this block.`
                        : "First time this exercise has been logged with load."}
                    </div>
                  </Card>
                ))}
              </>
            )}

            {summary.feedback && (
              <>
                <div style={{ ...sectionEyebrow, marginTop: "var(--space-4)" }}>HOW IT FELT</div>
                <Card>
                  <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                    {FEEDBACK_FIELDS.map(([key, label]) => {
                      const value = summary.feedback![key];
                      return <Stat key={key} label={label} value={value === null ? "—" : `${value}/5`} />;
                    })}
                  </div>
                  <p style={{ ...muted, marginTop: "var(--space-2)" }}>
                    Averaged over {summary.feedback.count} check-in{summary.feedback.count === 1 ? "" : "s"}.
                  </p>
                </Card>
              </>
            )}

            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginTop: "var(--space-4)" }}>
              {!summary.completedAt && (
                <Button onClick={markComplete} disabled={marking}>
                  {marking ? "Marking complete…" : "Mark program complete"}
                </Button>
              )}
              <Button variant="outline" onClick={() => router.push(`/programs/${summary.id}/summary`)}>
                Full program summary
              </Button>
              <Button variant="outline" onClick={() => router.push("/generate")}>
                Generate the next block →
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
