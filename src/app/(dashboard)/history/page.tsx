"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { HistoryWorkout } from "@/lib/history/stats";
import { flagsBySetId } from "@/lib/history/flags";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Link } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow, muted } from "@/components/ds/text";
import { dateKey as dayKey } from "@/lib/programs/schedule";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Sequential ramp through the warm neutrals into Ochre — no cool steps. */
function heatColor(count: number): string {
  if (count <= 0) return "var(--color-bg-sunken)";
  if (count === 1) return "var(--sand-400)";
  if (count === 2) return "var(--sun)";
  if (count === 3) return "var(--ochre)";
  return "var(--ochre-dark)";
}

function csvCell(v: string | number | null): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function HistoryPage() {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<HistoryWorkout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);
  const [view, setView] = useState<{ y: number; m: number }>({ y: now.getFullYear(), m: now.getMonth() });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [openWorkout, setOpenWorkout] = useState<string | null>(null);

  const [confirmText, setConfirmText] = useState("");
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        // A non-2xx still has a JSON body (parseable) — only `res.ok` tells
        // us it failed. Without this check a 500 silently rendered as "no
        // history" instead of an error, which is what made a genuine load
        // failure look exactly like deleted data.
        if (!res.ok) throw new Error("Could not load your history.");
        return res.json();
      })
      .then((data) => {
        if (data?.workouts) setWorkouts(data.workouts);
        setLoading(false);
      })
      .catch(() => { setError("Could not load your history."); setLoading(false); });
  }, [router]);

  // date-key -> workouts on that local day
  const byDay = useMemo(() => {
    const m = new Map<string, HistoryWorkout[]>();
    for (const w of workouts) {
      const k = dayKey(new Date(w.date));
      const arr = m.get(k) ?? [];
      arr.push(w);
      m.set(k, arr);
    }
    return m;
  }, [workouts]);

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
    const lead = first.getDay(); // 0=Sun
    const out: (Date | null)[] = [];
    for (let i = 0; i < lead; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(new Date(view.y, view.m, d));
    return out;
  }, [view]);

  function shiftMonth(delta: number) {
    setSelectedDay(null);
    setOpenWorkout(null);
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  function exportCsv() {
    const header = ["date", "session", "exercise", "set", "reps", "load", "rpe"];
    const rows = [header.join(",")];
    for (const w of [...workouts].reverse()) {
      // Local timestamp (YYYY-MM-DD HH:mm), not UTC, to match what the user sees.
      const dt = new Date(w.date);
      const p = (n: number) => String(n).padStart(2, "0");
      const d = `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())} ${p(dt.getHours())}:${p(dt.getMinutes())}`;
      for (const s of w.sets) {
        rows.push([d, w.sessionName ?? "", s.exerciseName, s.setNumber, s.reps, s.load, s.rpe ?? ""].map(csvCell).join(","));
      }
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gymclub-workouts-${dayKey(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function deleteAll() {
    setDeleting(true);
    setError(null);
    const res = await fetch("/api/history", { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not delete history.");
      setDeleting(false);
      return;
    }
    setWorkouts([]);
    setSelectedDay(null);
    setOpenWorkout(null);
    setShowDelete(false);
    setConfirmText("");
    setDeleting(false);
  }

  const dayWorkouts = selectedDay ? byDay.get(selectedDay) ?? [] : [];

  // Every exercise with at least one flagged set — one line, shown nothing
  // otherwise (docs/edit-history-weights.md).
  const flaggedExerciseNames = useMemo(() => {
    const names = new Set<string>();
    for (const f of flagsBySetId(workouts).values()) names.add(f.exerciseName);
    return Array.from(names).sort();
  }, [workouts]);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        {/* History is reached from the profile menu on almost every screen, so
            "Back" has no single sensible destination — it has to mean
            whatever page actually sent you here. */}
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>Workout history</h1>
        {/* "Personal bests" used to live here too, but it's now also a /more
            row (docs/ui-refactor.md Step 3), and dropping the duplicate is
            what makes this row fit at 320–375px without wrapping mid-label —
            Import and Export CSV are the two actions unique to this screen. */}
        <div style={{ marginLeft: "auto", display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <Button variant="outline" size="sm" onClick={() => router.push("/history/import")}>Import</Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={workouts.length === 0}>Export CSV</Button>
        </div>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        {error && <Notice tone="danger">{error}</Notice>}

        {flaggedExerciseNames.length > 0 && (
          <Notice tone="info" label="FLAGGED">
            Some sets look wrong in:{" "}
            {flaggedExerciseNames.map((n, i) => (
              <span key={n}>
                {i > 0 && ", "}
                <Link underline href={`/history/exercise/${encodeURIComponent(n)}`}>{n}</Link>
              </span>
            ))}
          </Notice>
        )}

        {loading ? (
          <p style={muted}>Loading…</p>
        ) : (
          <>
            {/* Calendar. No `maxWidth` cap on the card any more, and less of
                its own padding — both free up width for the day cells, which
                is the scarce dimension: 7 columns at 320–375px can't reach a
                true 48px width even edge-to-edge (320px / 7 ≈ 46px with zero
                padding or gap at all), so height is what can actually hit the
                floor. Cells drop the forced 1:1 aspect ratio and get a 48px
                minimum height instead — the fully achievable half of "48x48",
                rather than a cramped square that hits neither dimension. */}
            <Card padding="10px" style={{ marginBottom: "var(--gap-inline)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                <Button variant="ghost" size="sm" onClick={() => shiftMonth(-1)} aria-label="Previous month">←</Button>
                <strong style={{ fontFamily: "var(--font-display)", fontSize: "18px", fontWeight: 700, color: "var(--color-text-primary)" }}>{MONTHS[view.m]} {view.y}</strong>
                <Button variant="ghost" size="sm" onClick={() => shiftMonth(1)} aria-label="Next month">→</Button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "3px" }}>
                {WEEKDAYS.map((d) => (
                  <div key={d} style={{ textAlign: "center", fontFamily: "var(--font-mono)", fontSize: "var(--text-micro-size)", letterSpacing: "var(--text-micro-tracking)", color: "var(--color-text-muted)", textTransform: "uppercase" }}>{d}</div>
                ))}
                {cells.map((d, i) => {
                  if (!d) return <div key={`e${i}`} />;
                  const k = dayKey(d);
                  const count = byDay.get(k)?.length ?? 0;
                  const isSel = selectedDay === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => { setSelectedDay(k); setOpenWorkout(null); }}
                      title={`${count} workout${count === 1 ? "" : "s"}`}
                      style={{
                        minHeight: "48px", borderRadius: "6px", cursor: "pointer",
                        background: heatColor(count),
                        border: isSel ? "2px solid var(--color-text-primary)" : "1px solid var(--color-border-hairline)",
                        color: count >= 3 ? "var(--bark-950)" : "var(--color-text-secondary)",
                        fontFamily: "var(--font-mono)", fontSize: "var(--text-label-size)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        transition: "var(--transition-colors)",
                      }}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "14px", fontFamily: "var(--font-mono)", fontSize: "var(--text-micro-size)", letterSpacing: "var(--text-micro-tracking)", color: "var(--color-text-muted)" }}>
                <span>LESS</span>
                {[0, 1, 2, 3, 4].map((c) => (
                  <span key={c} style={{ width: "12px", height: "12px", borderRadius: "3px", background: heatColor(c), border: "1px solid var(--color-border-hairline)" }} />
                ))}
                <span>MORE</span>
              </div>
            </Card>

            {/* Selected day workouts */}
            {selectedDay && (
              <div style={{ marginTop: "var(--gap-section)" }}>
                <h2 style={{ ...eyebrow, marginBottom: "var(--gap-inline)" }}>
                  {new Date(selectedDay).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }).toUpperCase()} — {dayWorkouts.length} WORKOUT{dayWorkouts.length === 1 ? "" : "S"}
                </h2>
                {dayWorkouts.length === 0 && <p style={muted}>No workouts logged.</p>}
                {dayWorkouts.map((w) => (
                  <Card key={w.id} padding="18px" style={{ marginBottom: "var(--gap-inline)" }}>
                    <button
                      type="button"
                      onClick={() => setOpenWorkout(openWorkout === w.id ? null : w.id)}
                      aria-expanded={openWorkout === w.id}
                      style={{ display: "flex", justifyContent: "space-between", width: "100%", background: "transparent", border: "none", cursor: "pointer", padding: 0, alignItems: "baseline", gap: "var(--space-2)" }}
                    >
                      <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, color: "var(--color-text-primary)", fontSize: "18px" }}>{w.sessionName ?? "Workout"}</span>
                      <span style={{ ...eyebrow, whiteSpace: "nowrap" }}>
                        {new Date(w.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {w.sets.length} SETS {openWorkout === w.id ? "▲" : "▼"}
                      </span>
                    </button>
                    {openWorkout === w.id && (
                      <div style={{ marginTop: "12px" }}>
                        {groupByExercise(w).map((g) => (
                          <div key={g.name} style={{ marginBottom: "var(--gap-inline)" }}>
                            <button
                              type="button"
                              onClick={() => router.push(`/history/exercise/${encodeURIComponent(g.name)}`)}
                              style={{ background: "transparent", border: "none", color: "var(--color-text-link)", fontFamily: "var(--font-body)", fontWeight: 600, fontSize: "var(--text-label-size)", cursor: "pointer", padding: 0 }}
                            >
                              {g.name} →
                            </button>
                            <div style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                              {g.sets.map((s) => `${s.reps}×${s.load}kg${s.rpe ? ` @${s.rpe}` : ""}`).join("  ·  ")}
                            </div>
                          </div>
                        ))}
                        {w.feedback && (
                          <div style={{ marginTop: "var(--space-2)", fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-secondary)", borderTop: "var(--border-hairline)", paddingTop: "var(--space-2)" }}>
                            Energy {w.feedback.energyLevel}/5 · Sleep {w.feedback.sleepQuality}/5 · Soreness {w.feedback.soreness}/5 · Difficulty {w.feedback.perceivedDifficulty}/5
                            {w.feedback.notes ? ` — ${w.feedback.notes}` : ""}
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )}

            {/* Danger zone */}
            <div style={{ marginTop: "var(--space-6)", border: "1px solid var(--color-status-danger)", borderRadius: "var(--radius-lg)", padding: "var(--gap-section)", background: "var(--color-status-danger-wash)" }}>
              <div style={{ ...eyebrow, color: "var(--color-status-danger)", marginBottom: "6px" }}>DANGER ZONE</div>
              <h2 style={{ fontFamily: "var(--font-display)", fontSize: "22px", fontWeight: 700, color: "var(--color-status-danger)", marginBottom: "6px" }}>Delete all workout history</h2>
              <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-secondary)", marginBottom: "12px" }}>
                Permanently removes every logged workout, set, and feedback entry. Your programs and preferences are kept. This can&apos;t be undone.
              </p>
              {!showDelete ? (
                <Button variant="danger" size="sm" onClick={() => setShowDelete(true)}>Delete all data</Button>
              ) : (
                <div>
                  <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-primary)", marginBottom: "var(--space-2)" }}>
                    Type <strong>DELETE</strong> to confirm:
                  </p>
                  <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="DELETE"
                      aria-label="Type DELETE to confirm"
                      style={{ padding: "12px 14px", border: "var(--border-default)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-body)", fontSize: "16px", color: "var(--color-text-primary)", background: "var(--color-bg-page)", outline: "none" }}
                    />
                    <Button variant="danger" size="sm" onClick={deleteAll} disabled={confirmText !== "DELETE" || deleting}>
                      {deleting ? "Deleting…" : "Permanently delete"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => { setShowDelete(false); setConfirmText(""); }}>Cancel</Button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function groupByExercise(w: HistoryWorkout): { name: string; sets: HistoryWorkout["sets"] }[] {
  const m = new Map<string, HistoryWorkout["sets"]>();
  for (const s of w.sets) {
    const arr = m.get(s.exerciseName) ?? [];
    arr.push(s);
    m.set(s.exerciseName, arr);
  }
  return Array.from(m.entries()).map(([name, sets]) => ({ name, sets: sets.sort((a, b) => a.setNumber - b.setNumber) }));
}

