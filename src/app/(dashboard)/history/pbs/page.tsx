"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { aggregateExercisePBs, type HistoryWorkout } from "@/lib/history/stats";
import AppHeader from "@/components/app/AppHeader";
import { Button } from "@/components/ds";
import { muted } from "@/components/ds/text";

export default function PersonalBestsPage() {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<HistoryWorkout[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => { if (res.status === 401) { router.push("/login"); return null; } return res.json(); })
      .then((data) => { if (data?.workouts) setWorkouts(data.workouts); setLoading(false); })
      .catch(() => setLoading(false));
  }, [router]);

  const pbs = useMemo(() => aggregateExercisePBs(workouts), [workouts]);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        {/* Reached from history's own "Personal bests" button, but also
            straight from the profile menu on any screen — router.back()
            covers both instead of assuming the first. */}
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>Personal bests</h1>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        {loading ? (
          <p style={muted}>Loading…</p>
        ) : pbs.length === 0 ? (
          <p style={muted}>No workouts logged yet — your personal bests will appear here.</p>
        ) : (
          <div style={{ background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)", overflow: "hidden" }}>
            {/* fontSize bumped from --text-meta-size (11px, under the 12px
                floor) to --text-eyebrow-size (12px). "Heaviest" shortened to
                "Heavy" — at 320px each numeric column is ~40px, too narrow
                for the full word at any size that still clears 12px, so it
                wrapped; the other three headers were already short enough
                to fit. */}
            <div style={{ ...row, fontFamily: "var(--font-mono)", fontWeight: 400, color: "var(--color-text-muted)", fontSize: "var(--text-eyebrow-size)", textTransform: "uppercase", letterSpacing: "var(--text-meta-tracking)" }}>
              <span style={{ flex: 2 }}>Exercise</span>
              <span style={col}>Heavy</span>
              <span style={col}>1RM</span>
              <span style={col}>3RM</span>
              <span style={col}>Last %</span>
            </div>
            {pbs.map((p) => (
              <div key={p.name} style={row}>
                <button
                  type="button"
                  onClick={() => router.push(`/history/exercise/${encodeURIComponent(p.name)}`)}
                  style={{ flex: 2, textAlign: "left", background: "transparent", border: "none", color: "var(--color-text-link)", fontFamily: "var(--font-body)", fontWeight: 600, fontSize: "var(--text-label-size)", cursor: "pointer", padding: 0 }}
                >
                  {p.name} →
                </button>
                <span style={{ ...col, color: "var(--color-text-primary)", fontWeight: 600 }}>{p.heaviestLoad}</span>
                <span style={{ ...col, color: "var(--color-text-secondary)" }}>{p.best1RM}</span>
                <span style={{ ...col, color: "var(--color-text-secondary)" }}>{p.best3RM}</span>
                <span style={{ ...col, color: p.lastPercentOfPB >= 100 ? "var(--color-status-success)" : "var(--color-text-secondary)", fontWeight: p.lastPercentOfPB >= 100 ? 600 : 400 }}>{p.lastPercentOfPB}%</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "12px var(--space-3)", borderBottom: "var(--border-hairline)", fontSize: "var(--text-label-size)" };
const col: React.CSSProperties = { flex: 1, textAlign: "right" };
