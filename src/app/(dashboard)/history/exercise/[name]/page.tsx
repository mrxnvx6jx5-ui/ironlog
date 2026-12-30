"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  aggregateExercisePBs,
  exerciseTimeline,
  round1,
  type HistoryWorkout,
  type HistorySet,
  type ExercisePB,
  type ExercisePoint,
} from "@/lib/history/stats";
import { flagsBySetId, workoutIdForSet } from "@/lib/history/flags";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import { eyebrow, muted } from "@/components/ds/text";
import Notice from "@/components/app/Notice";
import Stat from "@/components/app/Stat";
import { ExerciseAnimation } from "@/components/ExerciseAnimation";
import EditSetSheet, { type EditSetSheetSet } from "@/components/app/history/EditSetSheet";

type OpenSet = { workoutId: string; date: string; set: EditSetSheetSet };

export default function ExerciseDetailPage() {
  const router = useRouter();
  const params = useParams();
  const name = decodeURIComponent(String(params.name ?? ""));

  const [workouts, setWorkouts] = useState<HistoryWorkout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Exercise overhaul Step 4 Part C items 7-8 (docs/exercise-overhaul.md):
  // looked up by name, same as the rest of this page — works for active,
  // archived and legacy exercises alike (see /api/exercise-animation's own
  // comment for why a name lookup is correct here rather than needing an id).
  // undefined = not yet fetched, null = fetched and there's no mapping —
  // both render nothing; the distinction only matters to the fetch effect.
  const [animationSlug, setAnimationSlug] = useState<string | null | undefined>(undefined);
  const [openSet, setOpenSet] = useState<OpenSet | null>(null);

  const loadHistory = useCallback(() => {
    setError(null);
    return fetch("/api/history")
      .then((res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        // A non-2xx still parses as JSON — only `res.ok` tells us it failed.
        // Without this check a load failure rendered as "no history", which
        // is indistinguishable from the data actually being gone.
        if (!res.ok) throw new Error("Could not load your history.");
        return res.json();
      })
      .then((data) => { if (data?.workouts) setWorkouts(data.workouts); setLoading(false); })
      .catch(() => { setError("Could not load your history."); setLoading(false); });
  }, [router]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!name) return;
    fetch(`/api/exercise-animation?name=${encodeURIComponent(name)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setAnimationSlug(data?.animation?.artSlug ?? null))
      .catch(() => setAnimationSlug(null));
  }, [name]);

  const pb: ExercisePB | undefined = useMemo(
    () => aggregateExercisePBs(workouts).find((p) => p.name === name),
    [workouts, name]
  );
  const timeline: ExercisePoint[] = useMemo(() => exerciseTimeline(workouts, name), [workouts, name]);

  // Every logged set for this exercise → count and average load.
  const allSets = useMemo(() => timeline.flatMap((t) => t.sets), [timeline]);
  const liftsRecorded = allSets.length;
  const avgLoad = useMemo(
    () => (allSets.length ? round1(allSets.reduce((a, s) => a + s.load, 0) / allSets.length) : 0),
    [allSets]
  );

  // Every flagged set across all history, keyed by SetLog id — filtered to
  // this exercise below, since the detector runs over the whole account.
  const flagsMap = useMemo(() => flagsBySetId(workouts), [workouts]);
  const flaggedCount = useMemo(
    () => Array.from(flagsMap.values()).filter((f) => f.exerciseName === name).length,
    [flagsMap, name]
  );

  function openSetEditor(s: HistorySet, date: string) {
    if (!s.id) return;
    const workoutId = workoutIdForSet(workouts, s.id);
    if (!workoutId) return;
    setOpenSet({
      workoutId,
      date,
      set: {
        id: s.id,
        setNumber: s.setNumber,
        reps: s.reps,
        load: s.load,
        originalLoad: s.originalLoad ?? null,
        loadConfirmedAt: s.loadConfirmedAt ?? null,
      },
    });
  }

  // Other sets in the SAME workout, same exercise, currently at the same
  // load, not yet corrected — mirrors the API's own batch-correct rule
  // (PATCH /api/workouts/[id]/sets), so this never offers a batch the server
  // would refuse.
  const batchCandidates = useMemo(() => {
    if (!openSet) return [];
    const workout = workouts.find((w) => w.id === openSet.workoutId);
    if (!workout) return [];
    return workout.sets
      .filter(
        (s) =>
          s.exerciseName === name &&
          !s.warmup &&
          s.id &&
          s.id !== openSet.set.id &&
          s.load === openSet.set.load &&
          (s.originalLoad ?? null) === null
      )
      .map((s) => ({ id: s.id as string, setNumber: s.setNumber }));
  }, [openSet, workouts, name]);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        {/* Reached from a history day's set list, the PBs table, and a
            program summary's new-bests list — three different places, so
            "Back" has to mean whichever of them actually sent you here. */}
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>{name}</h1>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        {/* Exercise overhaul Step 4 Part C item 7: shown whenever a mapping
            exists, independent of whether this exercise has any logged
            history — ExerciseAnimation itself renders nothing while loading
            or when there's no art, so there's never a broken placeholder. */}
        {animationSlug && (
          <div style={{ display: "flex", justifyContent: "center", marginBottom: "var(--gap-inline)" }}>
            <ExerciseAnimation slug={animationSlug} size={160} />
          </div>
        )}

        {loading ? (
          <p style={muted}>Loading…</p>
        ) : error ? (
          <Notice tone="danger">{error}</Notice>
        ) : !pb ? (
          <p style={muted}>No history recorded for this exercise yet.</p>
        ) : (
          <>
            {flaggedCount > 0 && (
              <Notice tone="info" label="FLAGGED" style={{ marginBottom: "var(--gap-inline)" }}>
                {flaggedCount} set{flaggedCount === 1 ? "" : "s"} look{flaggedCount === 1 ? "s" : ""} wrong. It may be
                affecting your personal best.
              </Notice>
            )}

            {/* PB cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "var(--gap-inline)", marginBottom: "var(--gap-inline)" }}>
              <Stat boxed label="HEAVIEST" value={`${pb.heaviestLoad} kg`} />
              <Stat boxed label="EST. 1RM" value={`${pb.best1RM} kg`} />
              <Stat boxed label="EST. 3RM" value={`${pb.best3RM} kg`} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "var(--gap-inline)", marginBottom: "12px" }}>
              <Stat boxed label="LIFTS RECORDED" value={String(liftsRecorded)} />
              <Stat boxed label="AVG LIFT WEIGHT" value={`${avgLoad} kg`} />
            </div>

            <Card padding="var(--space-3)" style={{ marginBottom: "var(--gap-inline)" }}>
              <div style={eyebrow}>LAST SESSION</div>
              <div style={{ fontSize: "15px", color: "var(--color-text-primary)", marginTop: "var(--space-1)" }}>
                {pb.lastHeaviest} kg — <strong style={{ color: pb.lastPercentOfPB >= 100 ? "var(--color-status-success)" : "var(--color-brand-primary)" }}>{pb.lastPercentOfPB}%</strong> of your heaviest
                {pb.lastDate ? ` · ${new Date(pb.lastDate).toLocaleDateString()}` : ""}
              </div>
            </Card>

            {/* Weight-over-time chart with the PB reference line */}
            <h2 style={{ ...eyebrow, margin: "var(--space-4) 0 var(--gap-inline)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)" }}>
              WEIGHT OVER TIME · {timeline.length} SESSION{timeline.length === 1 ? "" : "S"}
            </h2>
            <Card padding="var(--space-3)" style={{ marginBottom: "var(--gap-inline)" }}>
              <WeightChart timeline={timeline} pbLoad={pb.heaviestLoad} />
            </Card>

            {/* Per-session detail — each set is its own button, so a flagged
                or already-corrected set can be opened and edited directly. */}
            <Card padding="var(--space-3)">
              {timeline.slice().reverse().map((t) => (
                <div key={t.date} style={{ padding: "var(--space-2) 0", borderBottom: "var(--border-hairline)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", marginBottom: "6px" }}>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-secondary)" }}>
                      {new Date(t.date).toLocaleDateString()}
                    </div>
                    <div style={{ fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-muted)" }}>
                      <span style={{ color: "var(--color-text-primary)", fontWeight: 600 }}>{t.heaviestLoad} kg</span> · e1RM {t.best1RM}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {t.sets.slice().sort((a, b) => a.setNumber - b.setNumber).map((s) => {
                      const flag = s.id ? flagsMap.get(s.id) : undefined;
                      const corrected = (s.originalLoad ?? null) !== null;
                      return (
                        <button
                          key={s.id ?? `${t.date}-${s.setNumber}`}
                          type="button"
                          onClick={() => openSetEditor(s, t.date)}
                          disabled={!s.id}
                          aria-label={`Set ${s.setNumber}: ${s.reps} reps at ${s.load} kg${flag ? ", flagged" : corrected ? ", edited" : ""}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            minHeight: "48px",
                            padding: "8px 12px",
                            borderRadius: "var(--radius-sm)",
                            border: flag ? "1px solid var(--ochre)" : "var(--border-default)",
                            background: "var(--color-bg-page)",
                            fontFamily: "var(--font-body)",
                            fontSize: "var(--text-label-size)",
                            color: "var(--color-text-primary)",
                            cursor: s.id ? "pointer" : "default",
                          }}
                        >
                          <span>
                            Set {s.setNumber}: {s.reps}×{s.load} kg{s.rpe ? ` @${s.rpe}` : ""}
                          </span>
                          {flag && <Tag tone="ochre" size="sm">Flagged</Tag>}
                          {!flag && corrected && <Tag tone="neutral" size="sm">Edited</Tag>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </Card>
          </>
        )}
      </div>

      {openSet && (
        <EditSetSheet
          exerciseName={name}
          date={openSet.date}
          workoutId={openSet.workoutId}
          set={openSet.set}
          flag={flagsMap.get(openSet.set.id) ?? null}
          batchCandidates={batchCandidates}
          heaviestLoad={pb?.heaviestLoad ?? 0}
          allLoads={allSets}
          onClose={() => setOpenSet(null)}
          onSaved={() => {
            setOpenSet(null);
            loadHistory();
          }}
        />
      )}
    </div>
  );
}

/** Inline SVG line chart: heaviest load per session over time, with a dashed PB line. */
function WeightChart({ timeline, pbLoad }: { timeline: ExercisePoint[]; pbLoad: number }) {
  if (timeline.length === 0) return <p style={muted}>No data yet.</p>;

  const W = 340, H = 180, padL = 40, padR = 14, padT = 14, padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = timeline.length;
  const yMax = Math.max(pbLoad * 1.08, 1);

  const x = (i: number) => padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (load: number) => padT + plotH - (load / yMax) * plotH;
  const pbY = y(pbLoad);

  const linePoints = timeline.map((t, i) => `${x(i)},${y(t.heaviestLoad)}`).join(" ");
  const first = new Date(timeline[0].date).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const last = new Date(timeline[n - 1].date).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  /* currentColor is not used here because the SVG sits on a Bone card and the
     series must stay Ochre regardless of inherited text colour. */
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }} role="img" aria-label="Heaviest load per session over time">
      {/* axes */}
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="var(--color-border-default)" strokeWidth={1} />
      <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="var(--color-border-default)" strokeWidth={1} />

      {/* PB reference line */}
      <line x1={padL} y1={pbY} x2={W - padR} y2={pbY} stroke="var(--color-status-success)" strokeWidth={1.5} strokeDasharray="4 3" />
      <text x={W - padR} y={pbY - 4} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-status-success)">PB {pbLoad} kg</text>

      {/* y ticks: 0 and PB */}
      <text x={padL - 6} y={padT + plotH} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">0</text>
      <text x={padL - 6} y={y(pbLoad) + 3} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">{pbLoad}</text>

      {/* series */}
      {n > 1 && <polyline points={linePoints} fill="none" stroke="var(--color-brand-primary)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
      {timeline.map((t, i) => (
        <circle key={t.date} cx={x(i)} cy={y(t.heaviestLoad)} r={3} fill="var(--color-brand-primary)" />
      ))}

      {/* x labels */}
      <text x={padL} y={H - 6} textAnchor="start" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">{first}</text>
      {n > 1 && <text x={W - padR} y={H - 6} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">{last}</text>}
    </svg>
  );
}
