"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import type { TagTone } from "@/components/ds/Tag";
import { eyebrow, muted, sectionEyebrow } from "@/components/ds/text";
import Stat from "@/components/app/Stat";
import type { ProgramStatus } from "@/lib/programs/program-summary";
import { formatTrainingTime } from "@/lib/programs/program-summary";
import type { BlockProgress } from "@/lib/programs/block-progress";
import { shortDate } from "@/lib/programs/block-progress";

/**
 * Key metrics for a program: what it adds up to so far, viewable the same way
 * whether it's the one you're training right now or one you finished last
 * year. See /api/programs/[id]/summary and lib/programs/program-summary for
 * why an active and a completed program need different data to answer that.
 */

type Totals = {
  sessionsTrained: number;
  totalSets: number;
  totalVolume: number;
  totalDurationSeconds: number;
  distinctExercises: number;
  firstTrainedDate: string | null;
  lastTrainedDate: string | null;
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

type Payload = {
  id: string;
  name: string;
  description: string | null;
  goal: string | null;
  status: ProgramStatus;
  createdAt: string;
  completedAt: string | null;
  sessionsInProgram: number;
  week: number | null;
  totalWeeks: number | null;
  focus: string | null;
  focusDetail: string | null;
  block: BlockProgress | null;
  totals: Totals;
  newPBs: NewPB[];
  feedback: Feedback | null;
};

const STATUS_TAG: Record<ProgramStatus, { label: string; tone: TagTone }> = {
  active: { label: "Active", tone: "ochre" },
  completed: { label: "Completed", tone: "success" },
  archived: { label: "Archived", tone: "neutral" },
  inactive: { label: "Inactive", tone: "neutral" },
};

const FEEDBACK_FIELDS: Array<[keyof Feedback, string]> = [
  ["avgEnergy", "Energy"],
  ["avgSleep", "Sleep"],
  ["avgSoreness", "Soreness"],
  ["avgMotivation", "Motivation"],
  ["avgDifficulty", "Difficulty"],
];

function dateLabel(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

export default function ProgramSummaryPage() {
  const router = useRouter();
  const params = useParams();
  const id = decodeURIComponent(String(params.id ?? ""));

  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
    fetch(`/api/programs/${encodeURIComponent(id)}/summary?tz=${tz}`)
      .then(async (res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setError(d.error || "Could not load this program.");
          return null;
        }
        return res.json();
      })
      .then((d) => { if (d) setData(d); setLoading(false); })
      .catch(() => { setError("Could not load this program."); setLoading(false); });
  }, [id, router]);

  const status = data ? STATUS_TAG[data.status] : null;
  // A dash of period, read from whatever the block actually knows: the
  // schedule's own start where there's still one, otherwise the first day
  // anything was logged, otherwise nothing worth printing.
  const startedLabel = data ? dateLabel(data.totals.firstTrainedDate ?? data.createdAt) : "";
  const untrained = data && data.totals.sessionsTrained === 0 && !data.block;

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "680px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>

        {loading ? (
          <p style={{ ...muted, marginTop: "var(--space-3)" }}>Loading…</p>
        ) : error || !data ? (
          <Card style={{ marginTop: "var(--space-3)" }}>
            <p style={muted}>{error ?? "Could not load this program."}</p>
          </Card>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginTop: "var(--space-3)", flexWrap: "wrap" }}>
              <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: 700, color: "var(--color-text-primary)", margin: 0 }}>
                {data.name}
              </h1>
              {status && <Tag tone={status.tone} size="sm">{status.label}</Tag>}
            </div>
            {data.goal && <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", margin: "6px 0 0" }}>{data.goal}</p>}
            <div style={{ ...eyebrow, marginTop: "6px" }}>
              STARTED {startedLabel.toUpperCase()}
              {data.completedAt && ` · COMPLETED ${dateLabel(data.completedAt).toUpperCase()}`}
              {data.week !== null && ` · WEEK ${data.week}${data.totalWeeks ? ` OF ${data.totalWeeks}` : ""}`}
              {data.focus && ` · ${data.focus.toUpperCase()}`}
            </div>
            <Button variant="ghost" size="sm" onClick={() => router.push(`/programs/${data.id}/progression`)} style={{ marginTop: "var(--space-2)" }}>
              See planned progression by lift →
            </Button>

            {untrained ? (
              <Card style={{ marginTop: "var(--space-4)" }}>
                <p style={muted}>
                  Nothing has been logged against {data.name} yet. Once you train a session from it, its
                  totals and any new bests will show up here.
                </p>
              </Card>
            ) : (
              <>
                {/* Totals — the same regardless of status; a completed block
                    reports these exactly as it did the day it was finished. */}
                <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", margin: "var(--space-4) 0" }}>
                  <Stat boxed label="Sessions trained" value={String(data.totals.sessionsTrained)} />
                  <Stat boxed label="Total volume" value={`${data.totals.totalVolume.toLocaleString()}kg`} />
                  <Stat boxed label="Total sets" value={String(data.totals.totalSets)} />
                  <Stat boxed label="Time trained" value={formatTrainingTime(data.totals.totalDurationSeconds)} />
                  <Stat boxed label="Exercises trained" value={String(data.totals.distinctExercises)} />
                </div>

                {/* What's left — only exists while the program is still on the
                    calendar; completing or archiving it clears the schedule. */}
                {data.block && (
                  <>
                    <div style={sectionEyebrow}>STILL TO COME</div>
                    <Card style={{ marginBottom: "var(--space-4)" }}>
                      <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", marginBottom: data.block.upcoming.length > 0 ? "var(--space-3)" : 0 }}>
                        <Stat label="This block" value={`${data.block.sessionsDone}/${data.block.sessionsTotal}`} />
                        <Stat label="Left this week" value={String(data.block.remainingThisWeek)} />
                        {data.block.missed > 0 && <Stat label="Missed" value={String(data.block.missed)} />}
                      </div>
                      {data.block.upcoming.length > 0 && (
                        <div style={{ display: "grid", gap: "6px" }}>
                          {data.block.upcoming.map((s) => (
                            <div key={s.id} style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-2)", padding: "4px 0", borderTop: "var(--border-hairline)" }}>
                              <span style={{ fontSize: "var(--text-label-size)", color: s.missed ? "var(--color-status-danger)" : "var(--color-text-primary)" }}>
                                {s.sessionName}{s.isToday ? " · Today" : s.missed ? " · Missed" : ""}
                              </span>
                              <span style={{ ...eyebrow }}>{shortDate(s.date).toUpperCase()}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>
                  </>
                )}

                {/* New bests set during this block — measured against the
                    athlete's whole history, not just what this program has
                    seen, so a lift already at its ceiling from an earlier
                    block doesn't show up here for being merely repeated. */}
                {data.newPBs.length > 0 && (
                  <>
                    <div style={sectionEyebrow}>NEW BESTS THIS BLOCK</div>
                    {data.newPBs.map((pb) => (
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

                {/* How it felt — averaged over every check-in against this
                    program, so one hard week doesn't stand in for the block. */}
                {data.feedback && (
                  <>
                    <div style={{ ...sectionEyebrow, marginTop: data.newPBs.length > 0 ? "var(--space-4)" : 0 }}>HOW IT FELT</div>
                    <Card>
                      <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                        {FEEDBACK_FIELDS.map(([key, label]) => {
                          const value = data.feedback![key];
                          return <Stat key={key} label={label} value={value === null ? "—" : `${value}/5`} />;
                        })}
                      </div>
                      <p style={{ ...muted, marginTop: "var(--space-2)" }}>
                        Averaged over {data.feedback.count} check-in{data.feedback.count === 1 ? "" : "s"}.
                      </p>
                    </Card>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
