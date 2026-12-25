"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import { eyebrow, muted, sectionEyebrow } from "@/components/ds/text";
import Stat from "@/components/app/Stat";
import type { ExerciseSummary, SummaryFeedback } from "@/lib/workout/session-summary";
import { formatDuration } from "@/lib/workout/duration";
import { formatDistance } from "@/lib/workout/distance";

type Payload = {
  id: string;
  sessionId: string | null;
  sessionName: string;
  programName: string | null;
  program: { id: string; name: string; isFinalWorkout: boolean } | null;
  date: string;
  notes: string | null;
  durationSeconds: number | null;
  energyKJ: number | null;
  totals: { exercises: number; sets: number; reps: number; volumeKg: number; totalVolumeKg: number; warmupSets: number; topLoad: number | null };
  exercises: ExerciseSummary[];
  personalBests: string[];
  feedback: SummaryFeedback;
  completion: { done: number; programmed: number; pct: number | null };
};

const FEEDBACK_FIELDS: Array<[keyof NonNullable<SummaryFeedback>, string]> = [
  ["energyLevel", "Energy"],
  ["sleepQuality", "Sleep"],
  ["soreness", "Soreness"],
  ["motivation", "Motivation"],
  ["perceivedDifficulty", "Difficulty"],
];

function duration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return "—";
  const m = Math.round(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
}

/** What the athlete just did, read back to them. */
export default function WorkoutSummaryPage() {
  const router = useRouter();
  const params = useParams();
  const id = decodeURIComponent(String(params.id ?? ""));

  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
    fetch(`/api/workouts/${encodeURIComponent(id)}/summary?tz=${tz}`)
      .then(async (res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setError(d.error || "Could not load this workout.");
          return null;
        }
        return res.json();
      })
      .then((d) => { if (d) setData(d); setLoading(false); })
      .catch(() => { setError("Could not load this workout."); setLoading(false); });
  }, [id, router]);

  const dateLabel = data
    ? new Date(data.date).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })
    : "";

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "680px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>

        {loading ? (
          <p style={{ ...muted, marginTop: "var(--space-3)" }}>Loading…</p>
        ) : error || !data ? (
          <Card style={{ marginTop: "var(--space-3)" }}>
            <p style={muted}>{error ?? "Could not load this workout."}</p>
          </Card>
        ) : (
          <>
            <div style={{ ...eyebrow, marginTop: "var(--space-3)" }}>{dateLabel.toUpperCase()}</div>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: 700, color: "var(--color-text-primary)", margin: "var(--space-1) 0 var(--space-1)" }}>
              {data.sessionName}
            </h1>
            {data.programName && <div style={eyebrow}>{data.programName.toUpperCase()}</div>}

            {/* This was the last session still due on the block's calendar —
                a distinct, louder card rather than folding into the Tag row
                below, since this is a once-per-block thing to notice, not
                routine information about this one session. Colour is the
                only lever this design system allows for emphasis (no icons,
                no entrance animation), so the card leans on the same
                success tone the program's own "Completed" tag uses. */}
            {data.program?.isFinalWorkout && (
              <Card
                tone="default"
                style={{ marginTop: "var(--space-3)", border: "2px solid var(--color-status-success)" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
                  <Tag tone="success" size="sm">Block complete</Tag>
                  <span style={{ ...eyebrow }}>EVERY SESSION IN {data.program.name.toUpperCase()} IS LOGGED</span>
                </div>
                <p style={{ ...muted, marginTop: "var(--space-2)" }}>
                  That was the last session on this block&rsquo;s calendar. See how the whole thing tracked
                  against the plan — and what&rsquo;s next.
                </p>
                <Button
                  size="sm"
                  style={{ marginTop: "var(--space-2)" }}
                  onClick={() => router.push(`/programs/${data.program!.id}/complete`)}
                >
                  See the block summary →
                </Button>
              </Card>
            )}

            {data.personalBests.length > 0 && (
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", margin: "var(--space-3) 0" }}>
                {data.personalBests.map((n) => (
                  <Tag key={n} tone="ochre" size="sm">PB · {n}</Tag>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", margin: "var(--space-3) 0 var(--space-4)" }}>
              <Stat boxed label="Volume" value={`${data.totals.volumeKg.toLocaleString()}kg`} />
              {data.totals.totalVolumeKg > data.totals.volumeKg && (
                <Stat boxed label="Incl. warm-up" value={`${data.totals.totalVolumeKg.toLocaleString()}kg`} />
              )}
              <Stat boxed label="Sets" value={data.completion.programmed > 0 ? `${data.completion.done}/${data.completion.programmed}` : String(data.totals.sets)} />
              <Stat boxed label="Duration" value={duration(data.durationSeconds)} />
              {data.energyKJ !== null && <Stat boxed label="Energy" value={`${data.energyKJ.toLocaleString()}kJ`} />}
            </div>

            {/* Per exercise */}
            <div style={sectionEyebrow}>WHAT YOU DID</div>
            {data.exercises.length === 0 ? (
              <Card><p style={muted}>No sets were recorded against this session.</p></Card>
            ) : (
              data.exercises.map((ex) => (
                <Card key={ex.exerciseId} style={{ marginBottom: "var(--space-2)" }}>
                  <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-primary)" }}>{ex.name}</span>
                    {ex.isPB && <Tag tone="ochre" size="sm">PB</Tag>}
                  </div>

                  <div style={{ ...eyebrow, marginTop: "2px" }}>
                    PROGRAMMED {ex.programmed.sets}×{
                      ex.programmed.durationSeconds ? formatDuration(ex.programmed.durationSeconds)
                        : ex.programmed.distanceMeters ? formatDistance(ex.programmed.distanceMeters)
                        : ex.programmed.reps
                    }
                    {ex.programmed.loadTarget ? ` @ ${ex.programmed.loadTarget}KG` : ""}
                  </div>

                  {ex.warmupSets.length > 0 && (
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center", marginTop: "var(--space-2)" }}>
                      <span style={{ ...eyebrow, marginRight: "2px" }}>RAMP</span>
                      {ex.warmupSets.map((s) => (
                        <span
                          key={`w${s.setNumber}`}
                          style={{
                            fontFamily: "var(--font-mono)", fontSize: "12px",
                            background: "transparent", border: "1px dashed var(--color-border-default)",
                            borderRadius: "var(--radius-sm)", padding: "4px 8px",
                            color: "var(--color-text-muted)", fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {s.durationSeconds ? formatDuration(s.durationSeconds) : s.distanceMeters ? formatDistance(s.distanceMeters) : s.reps}{s.load > 0 ? ` × ${s.load}kg` : ""}
                        </span>
                      ))}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "var(--space-2)" }}>
                    {ex.sets.map((s) => (
                      <span
                        key={s.setNumber}
                        style={{
                          fontFamily: "var(--font-mono)", fontSize: "12px",
                          background: "var(--color-bg-surface)", border: "var(--border-hairline)",
                          borderRadius: "var(--radius-sm)", padding: "4px 8px",
                          color: "var(--color-text-secondary)", fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {s.durationSeconds ? formatDuration(s.durationSeconds) : s.distanceMeters ? formatDistance(s.distanceMeters) : s.reps}{s.load > 0 ? ` × ${s.load}kg` : ""}{s.rpe ? ` @${s.rpe}` : ""}
                      </span>
                    ))}
                  </div>

                  <div style={{ ...muted, marginTop: "var(--space-2)" }}>
                    {ex.volumeKg > 0 ? `${ex.volumeKg.toLocaleString()}kg volume` : "Bodyweight"}
                    {ex.totalVolumeKg > ex.volumeKg ? ` (${ex.totalVolumeKg.toLocaleString()}kg incl. ramp)` : ""}
                    {ex.estimated1RM ? ` · est 1RM ${ex.estimated1RM}kg` : ""}
                    {ex.isPB && ex.previousBest !== null ? ` · beat ${ex.previousBest}kg` : ""}
                  </div>
                </Card>
              ))
            )}

            {/* Feedback */}
            {data.feedback && (
              <>
                <div style={{ ...sectionEyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>HOW IT FELT</div>
                <Card>
                  <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                    {FEEDBACK_FIELDS.map(([key, label]) => (
                      <Stat key={key} label={label} value={`${data.feedback![key]}/5`} />
                    ))}
                  </div>
                  {data.feedback.notes && <p style={{ ...muted, marginTop: "var(--space-2)" }}>{data.feedback.notes}</p>}
                </Card>
              </>
            )}

            {data.notes && (
              <>
                <div style={{ ...sectionEyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>SESSION NOTES</div>
                <Card><p style={muted}>{data.notes}</p></Card>
              </>
            )}

            {data.sessionId && (
              <div style={{ marginTop: "var(--space-4)" }}>
                <Button variant="outline" size="sm" onClick={() => router.push(`/log?sessionId=${data.sessionId}`)}>
                  Do this session again
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
