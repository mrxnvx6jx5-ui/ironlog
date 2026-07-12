"use client";
import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { primeAudio, playRestStart, playRestEnd } from "@/lib/sound";
import RoundTimer, { type TimerConfig } from "@/components/app/RoundTimer";
import { estimateEnergyKJ, estimateDistanceKm } from "@/lib/energy";

type Exercise = { id: string; name: string; role: string | null; sets: number; warmupSets: number | null; reps: string; loadTarget: number | null; restSeconds: number | null; supersetGroup: string | null; library: { instructions: string | null; videoUrl: string | null; category: string | null } | null; };
type Section = { key: string; label: string; exercises: Exercise[] };
type Session = { id: string; name: string; exercises: Exercise[]; };
type SetEntry = { reps: string; load: string; done: boolean; warmup: boolean; };
type Feedback = { energy: number; sleep: number; soreness: number; motivation: number; difficulty: number; notes: string; };
type Rest = { exId: string; remaining: number; total: number };

const DEFAULT_REST = 90;

function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Which section an exercise belongs to (warm-up / main lift / superset / finisher / accessories).
function sectionInfo(ex: Exercise): { key: string; label: string } {
  if (ex.role === "warmup") return { key: "warmup", label: "Warm-up" };
  if (ex.role === "core") return { key: "core", label: "Main lift" };
  if (ex.supersetGroup) return { key: `ss-${ex.supersetGroup}`, label: `Block ${ex.supersetGroup}` };
  const cat = ex.library?.category;
  if (cat === "conditioning" || cat === "plyometric") return { key: "finisher", label: "Finisher" };
  return { key: "accessory", label: "Accessories" };
}

// Break a session into ordered sections of consecutive same-key exercises.
function buildSections(exs: Exercise[]): Section[] {
  const out: Section[] = [];
  for (const ex of exs) {
    const info = sectionInfo(ex);
    const last = out[out.length - 1];
    if (last && last.key === info.key) last.exercises.push(ex);
    else out.push({ ...info, exercises: [ex] });
  }
  const hasCore = out.some((s) => s.key === "core");
  for (const s of out) {
    if (s.key.startsWith("ss-")) s.label = s.exercises.length >= 3 ? `Circuit ${s.key.slice(3)}` : `Superset ${s.key.slice(3)}`;
    else if (s.key === "accessory" && !hasCore) s.label = out.length === 1 ? "Workout" : "Exercises";
  }
  return out;
}

function roleBadge(role: string | null): { text: string; color: string } | null {
  if (role === "warmup") return { text: "Warm-up", color: "#4169E1" };
  if (role === "core") return { text: "Core lift", color: "#F28500" };
  return null;
}

function LogWorkoutInner() {
  const params = useSearchParams();
  const router = useRouter();
  const sessionId = params.get("sessionId");
  // Optional round timer passed through from the freestyle builder.
  const timerOn = params.get("timer") === "1";
  const timerInitial: Partial<TimerConfig> = {
    work: Number(params.get("work")) || undefined,
    rest: Number(params.get("rest")) || undefined,
    sets: Number(params.get("sets")) || undefined,
    rounds: Number(params.get("rounds")) || undefined,
    roundRest: Number(params.get("roundRest")) || undefined,
  };
  const [showTimer, setShowTimer] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [sets, setSets] = useState<Record<string, SetEntry[]>>({});
  const [restByExercise, setRestByExercise] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [workoutLogId, setWorkoutLogId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>({ energy: 3, sleep: 3, soreness: 3, motivation: 3, difficulty: 3, notes: "" });

  // Session duration timer (pausable for interruptions).
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const pausedMsRef = useRef(0); // total time spent paused
  const pauseStartRef = useRef<number | null>(null); // when the current pause began

  const liveDurationSeconds = () => {
    if (startedAt == null) return 0;
    const pausedNow = pauseStartRef.current ? Date.now() - pauseStartRef.current : 0;
    return Math.max(0, Math.floor((Date.now() - startedAt - pausedMsRef.current - pausedNow) / 1000));
  };

  function togglePause() {
    if (pauseStartRef.current) {
      pausedMsRef.current += Date.now() - pauseStartRef.current;
      pauseStartRef.current = null;
      setPaused(false);
    } else {
      pauseStartRef.current = Date.now();
      setPaused(true);
    }
  }

  // Active rest countdown.
  const [rest, setRest] = useState<Rest | null>(null);
  // Which exercise's "how to" panel is expanded.
  const [infoOpen, setInfoOpen] = useState<string | null>(null);

  // Start splash + 5s countdown; completion summary; stop confirmation.
  const [started, setStarted] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [summary, setSummary] = useState<{ volume: number; sets: number; duration: number; energyKJ: number; distanceKm: number } | null>(null);
  const [profile, setProfile] = useState<{ sex: string | null; bodyweightKg: number | null } | null>(null);
  // Section tabs (does not affect timers). pendingTab holds a forward-jump awaiting confirmation.
  const [activeTab, setActiveTab] = useState(0);
  const [pendingTab, setPendingTab] = useState<number | null>(null);

  useEffect(() => {
    if (!sessionId) { router.push("/today"); return; }
    fetch("/api/sessions/" + sessionId)
      .then(res => { if (!res.ok) { router.push("/today"); return null; } return res.json(); })
      .then(data => {
        if (!data) return;
        setSession(data);
        const init: Record<string, SetEntry[]> = {};
        const restInit: Record<string, number> = {};
        data.exercises.forEach((ex: Exercise) => {
          const warm: SetEntry[] = Array.from({ length: ex.warmupSets ?? 0 }, () => ({ reps: ex.reps.split("-")[0], load: "", done: false, warmup: true }));
          const main: SetEntry[] = Array.from({ length: ex.sets }, () => ({ reps: ex.reps.split("-")[0], load: ex.loadTarget?.toString() || "", done: false, warmup: false }));
          init[ex.id] = [...warm, ...main];
          restInit[ex.id] = ex.restSeconds ?? DEFAULT_REST;
        });
        setSets(init);
        setRestByExercise(restInit);
        setLoading(false);
      });
  }, [sessionId, router]);

  // Profile (sex + bodyweight) for the energy estimate on completion.
  useEffect(() => {
    fetch("/api/onboarding")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.preferences) setProfile({ sex: d.preferences.sex ?? null, bodyweightKg: d.preferences.bodyweightKg ?? null }); })
      .catch(() => {});
  }, []);

  // Tick the session duration clock while logging (not during feedback). The
  // pause term is subtracted, so the clock freezes while paused.
  useEffect(() => {
    if (startedAt == null || showFeedback) return;
    const tick = () => {
      const pausedNow = pauseStartRef.current ? Date.now() - pauseStartRef.current : 0;
      setElapsed(Math.max(0, Math.floor((Date.now() - startedAt - pausedMsRef.current - pausedNow) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt, showFeedback]);

  // 5-second start countdown (silent), then start the clock.
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setStarted(true);
      setStartedAt(Date.now());
      setCountdown(null);
      return;
    }
    const id = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(id);
  }, [countdown]);

  function startSession() {
    primeAudio(); // silently unlock audio for later rest/timer sounds
    setCountdown(5);
  }

  // Rest countdown. Rings the bell when it reaches zero.
  const restActive = rest !== null;
  useEffect(() => {
    if (!restActive || paused) return; // pausing the session also pauses rest
    const id = setInterval(() => {
      setRest((r) => {
        if (!r) return r;
        const next = r.remaining - 1;
        if (next <= 0) {
          playRestEnd();
          return null;
        }
        return { ...r, remaining: next };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [restActive, paused]);

  function updateSet(exId: string, i: number, field: "reps" | "load", val: string) {
    setSets(prev => ({ ...prev, [exId]: prev[exId].map((s, j) => j === i ? { ...s, [field]: val } : s) }));
  }

  function toggleSet(exId: string, i: number) {
    setSets(prev => {
      const wasDone = prev[exId][i].done;
      const nextDone = !wasDone;
      // Ticking a set off completing it starts the rest timer.
      if (nextDone) {
        primeAudio();
        const total = restByExercise[exId] ?? DEFAULT_REST;
        if (total > 0) {
          playRestStart();
          setRest({ exId, remaining: total, total });
        }
      }
      return { ...prev, [exId]: prev[exId].map((s, j) => j === i ? { ...s, done: nextDone } : s) };
    });
  }

  function setExerciseRest(exId: string, seconds: number) {
    setRestByExercise(prev => ({ ...prev, [exId]: Math.max(0, seconds) }));
  }

  function adjustRest(delta: number) {
    setRest(r => (r ? { ...r, remaining: Math.max(0, r.remaining + delta) } : r));
  }

  // Working (non-warm-up) sets not yet ticked done.
  function remainingSets(): number {
    if (!session) return 0;
    return session.exercises.reduce((a, ex) => a + (sets[ex.id] || []).filter(s => !s.warmup && !s.done).length, 0);
  }

  function attemptFinish() {
    if (remainingSets() > 0) { setConfirmStop(true); return; }
    doFinish();
  }

  async function doFinish() {
    if (!session) return;
    setConfirmStop(false);
    setSaving(true); setError(null);
    // Only working (non-warm-up) sets are logged to history.
    const completed = session.exercises.flatMap(ex => (sets[ex.id] || []).filter(s => s.done && !s.warmup));
    const allSets = session.exercises.flatMap(ex =>
      (sets[ex.id] || []).filter(s => s.done && !s.warmup).map((s, idx) => ({
        exerciseId: ex.id, setNumber: idx + 1, reps: parseInt(s.reps) || 0, load: parseFloat(s.load) || 0,
      }))
    );
    const durationSeconds = liveDurationSeconds();
    const volume = completed.reduce((a, s) => a + (parseInt(s.reps) || 0) * (parseFloat(s.load) || 0), 0);
    const res = await fetch("/api/sessions/log", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.id, sets: allSets, durationSeconds }),
    });
    if (res.ok) {
      const log = await res.json();
      setRest(null);
      // Cardio-dominant session → estimate distance and use a higher MET.
      const cardioNames = session.exercises.filter((e) => e.library?.category === "cardio").map((e) => e.name);
      const isCardio = cardioNames.length > 0 && cardioNames.length >= session.exercises.length / 2;
      const energyKJ = estimateEnergyKJ({ sex: profile?.sex, bodyweightKg: profile?.bodyweightKg, durationSeconds, met: isCardio ? 8 : 5 });
      const distanceKm = isCardio ? estimateDistanceKm(cardioNames, durationSeconds) : 0;
      setSummary({ volume: Math.round(volume), sets: allSets.length, duration: durationSeconds, energyKJ, distanceKm });
      setWorkoutLogId(log.id);
      setShowFeedback(true); // stops the session timer (effect depends on showFeedback)
      setSaving(false);
    } else {
      try { const d = await res.json(); setError(d.error || "Failed to save"); } catch { setError("Failed to save"); }
      setSaving(false);
    }
  }

  async function submitFeedback() {
    setSaving(true);
    await fetch("/api/feedback", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workoutLogId, energyLevel: feedback.energy, sleepQuality: feedback.sleep, soreness: feedback.soreness, motivation: feedback.motivation, perceivedDifficulty: feedback.difficulty, notes: feedback.notes || undefined }),
    });
    router.push("/today");
  }

  function renderExerciseCard(ex: Exercise) {
    const badge = roleBadge(ex.role);
    let wi = 0, mi = 0;
    return (
      <div key={ex.id} style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px", marginBottom: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flexWrap: "wrap" }}>
            {badge && <span style={{ fontSize: "10px", fontWeight: 700, color: badge.color, border: `1px solid ${badge.color}`, borderRadius: "4px", padding: "1px 6px", textTransform: "uppercase", letterSpacing: "0.04em" }}>{badge.text}</span>}
            <h3 style={{ color: "#111827", fontSize: "14px", fontWeight: "500" }}>{ex.name}</h3>
            <button onClick={() => setInfoOpen(infoOpen === ex.id ? null : ex.id)} title="How to perform"
              style={{ background: "transparent", border: "1px solid #d1d5db", borderRadius: "50%", width: "20px", height: "20px", fontSize: "11px", color: "#6b7280", cursor: "pointer", flexShrink: 0, lineHeight: 1, padding: 0 }}>ⓘ</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }} title="Rest between sets">
            <span style={{ color: "#9ca3af", fontSize: "11px" }}>REST</span>
            <button onClick={() => setExerciseRest(ex.id, (restByExercise[ex.id] ?? DEFAULT_REST) - 15)} style={stepBtn}>−</button>
            <span style={{ color: "#374151", fontSize: "13px", fontVariantNumeric: "tabular-nums", minWidth: "42px", textAlign: "center" }}>{formatTime(restByExercise[ex.id] ?? DEFAULT_REST)}</span>
            <button onClick={() => setExerciseRest(ex.id, (restByExercise[ex.id] ?? DEFAULT_REST) + 15)} style={stepBtn}>+</button>
          </div>
        </div>

        {infoOpen === ex.id && (
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "12px", marginBottom: "12px" }}>
            <div style={{ fontSize: "11px", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "6px" }}>How to perform</div>
            <p style={{ fontSize: "13px", color: "#374151", lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap" }}>
              {ex.library?.instructions || "No instructions recorded for this exercise."}
            </p>
            <div style={{ marginTop: "10px" }}>
              {ex.library?.videoUrl ? (
                <a href={ex.library.videoUrl} target="_blank" rel="noreferrer"
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#F28500", color: "#fff", borderRadius: "6px", padding: "8px 12px", fontSize: "12px", fontWeight: 600, textDecoration: "none" }}>
                  ▶ Watch instruction video
                </a>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: "8px", background: "#f3f4f6", border: "1px dashed #d1d5db", borderRadius: "6px", padding: "10px 12px", fontSize: "12px", color: "#9ca3af" }}>
                  🎥 No video available for this exercise
                </div>
              )}
            </div>
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px", gap: "6px", marginBottom: "6px" }}>
          <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>SET</div>
          <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>REPS</div>
          <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>KG</div>
          <div></div>
        </div>
        {(sets[ex.id] || []).map((set, idx) => {
          const label = set.warmup ? `W${++wi}` : `${++mi}`;
          const numColor = set.done ? "#F28500" : set.warmup ? "#4169E1" : "#9ca3af";
          return (
            <div key={idx} style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px", gap: "6px", marginBottom: "6px", alignItems: "center", background: set.warmup ? "rgba(65,105,225,0.05)" : "transparent", borderRadius: "6px" }}>
              <div style={{ color: numColor, fontSize: "13px", textAlign: "center", fontWeight: "500" }} title={set.warmup ? "Warm-up set" : "Working set"}>{label}</div>
              <input value={set.reps} onChange={e => updateSet(ex.id, idx, "reps", e.target.value)} style={{ background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
              <input value={set.load} onChange={e => updateSet(ex.id, idx, "load", e.target.value)} placeholder="0" style={{ background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
              <button onClick={() => toggleSet(ex.id, idx)} style={{ background: set.done ? "#F28500" : "transparent", border: "1px solid " + (set.done ? "#F28500" : "#e5e7eb"), borderRadius: "6px", width: "36px", height: "36px", cursor: "pointer", fontSize: "14px", color: set.done ? "#fff" : "transparent" }}>{set.done ? "✓" : ""}</button>
            </div>
          );
        })}
      </div>
    );
  }

  if (loading) return <div style={{ minHeight: "100vh", background: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}><p style={{ color: "#9ca3af" }}>Loading...</p></div>;

  const ratingKeys = [
    { key: "energy", label: "Energy level" },
    { key: "sleep", label: "Sleep quality" },
    { key: "soreness", label: "Soreness" },
    { key: "motivation", label: "Motivation" },
    { key: "difficulty", label: "Perceived difficulty" },
  ];

  const sections = buildSections(session?.exercises ?? []);
  const currentTab = Math.min(activeTab, Math.max(0, sections.length - 1));
  const countRemainingIn = (exs: Exercise[]) =>
    exs.reduce((a, ex) => a + (sets[ex.id] || []).filter((s) => !s.warmup && !s.done).length, 0);
  const selectTab = (i: number) => {
    // Prompt when jumping ahead while the current section still has sets to log.
    if (i > currentTab && sections[currentTab] && countRemainingIn(sections[currentTab].exercises) > 0) {
      setPendingTab(i);
      return;
    }
    setActiveTab(i);
  };

  function renderSection(s: Section) {
    if (s.key.startsWith("ss-")) {
      return (
        <div style={{ border: "1px solid #4169E1", borderRadius: "10px", padding: "8px", marginBottom: "12px", background: "rgba(65,105,225,0.04)" }}>
          <div style={{ fontSize: "11px", fontWeight: 700, color: "#4169E1", textTransform: "uppercase", letterSpacing: "0.06em", padding: "2px 6px 8px" }}>
            {s.label} · alternate through, minimal rest between
          </div>
          {s.exercises.map((ex) => renderExerciseCard(ex))}
        </div>
      );
    }
    return s.exercises.map((ex) => renderExerciseCard(ex));
  }

  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#ffffff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
          <button onClick={() => router.push("/today")} style={{ background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" }}>Back</button>
          <h1 style={{ color: "#111827", fontSize: "16px", fontWeight: "500", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{showFeedback ? "How did that go?" : session?.name}</h1>
        </div>
        {started && !showFeedback && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <div title="Session time" style={{ display: "flex", alignItems: "center", gap: "6px", color: paused ? "#dc2626" : "#6b7280", fontSize: "14px", fontVariantNumeric: "tabular-nums" }}>
              <span style={{ fontSize: "12px" }}>⏱</span>{formatTime(elapsed)}
            </div>
            <button onClick={togglePause} title={paused ? "Resume" : "Pause"}
              style={{ background: paused ? "#F28500" : "transparent", border: "1px solid", borderColor: paused ? "#F28500" : "#e5e7eb", color: paused ? "#fff" : "#6b7280", borderRadius: "6px", padding: "5px 10px", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
              {paused ? "▶ Resume" : "⏸ Pause"}
            </button>
          </div>
        )}
      </div>
      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto", paddingBottom: rest ? "110px" : "20px" }}>
        {!started ? (
          <div style={{ textAlign: "center", padding: "48px 0" }}>
            {countdown === null ? (
              <>
                <div style={{ fontSize: "12px", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.08em" }}>Ready to train</div>
                <h2 style={{ fontSize: "22px", fontWeight: 700, color: "#111827", margin: "8px 0 2px" }}>{session?.name}</h2>
                <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px" }}>
                  {session?.exercises.length ?? 0} exercise{(session?.exercises.length ?? 0) === 1 ? "" : "s"} · {sections.length} section{sections.length === 1 ? "" : "s"}
                </p>
                <div style={{ textAlign: "left", marginBottom: "28px" }}>
                  {sections.map((s) => (
                    <div key={s.key} style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "12px 14px", marginBottom: "10px" }}>
                      <div style={{ fontSize: "11px", fontWeight: 700, color: "#F28500", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "6px" }}>{s.label}</div>
                      {s.exercises.map((ex) => (
                        <div key={ex.id} style={{ display: "flex", justifyContent: "space-between", gap: "10px", padding: "3px 0", fontSize: "13px" }}>
                          <span style={{ color: "#374151" }}>{ex.name}</span>
                          <span style={{ color: "#9ca3af", flexShrink: 0 }}>{ex.warmupSets ? `${ex.warmupSets}+` : ""}{ex.sets}×{ex.reps}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <button onClick={startSession} style={{ padding: "16px 44px", background: "#F28500", color: "#fff", border: "none", borderRadius: "10px", fontSize: "17px", fontWeight: 700, cursor: "pointer" }}>Start session</button>
              </>
            ) : (
              <>
                <div style={{ fontSize: "12px", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "16px" }}>Get ready…</div>
                <div style={{ fontSize: "110px", fontWeight: 800, color: "#F28500", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{countdown}</div>
              </>
            )}
          </div>
        ) : showFeedback ? (
          <>
            {summary && (
              <div style={{ textAlign: "center", background: "rgba(242,133,0,0.06)", border: "1px solid rgba(242,133,0,0.25)", borderRadius: "12px", padding: "22px", marginBottom: "20px" }}>
                <div style={{ fontSize: "34px" }}>🎉</div>
                <h2 style={{ fontSize: "20px", fontWeight: 700, color: "#111827", margin: "4px 0 2px" }}>Session complete!</h2>
                <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "16px" }}>Great work — that&apos;s another one in the bank.</p>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "20px" }}>
                  <div><div style={{ fontSize: "20px", fontWeight: 700, color: "#F28500" }}>{summary.volume.toLocaleString()} kg</div><div style={{ fontSize: "11px", color: "#9ca3af" }}>Total lifted</div></div>
                  <div><div style={{ fontSize: "20px", fontWeight: 700, color: "#F28500" }}>{summary.sets}</div><div style={{ fontSize: "11px", color: "#9ca3af" }}>Sets</div></div>
                  <div><div style={{ fontSize: "20px", fontWeight: 700, color: "#F28500" }}>{formatTime(summary.duration)}</div><div style={{ fontSize: "11px", color: "#9ca3af" }}>Time</div></div>
                  <div><div style={{ fontSize: "20px", fontWeight: 700, color: "#F28500" }}>{summary.energyKJ.toLocaleString()} kJ</div><div style={{ fontSize: "11px", color: "#9ca3af" }}>Energy</div></div>
                  {summary.distanceKm > 0 && (
                    <div><div style={{ fontSize: "20px", fontWeight: 700, color: "#F28500" }}>~{summary.distanceKm} km</div><div style={{ fontSize: "11px", color: "#9ca3af" }}>Distance</div></div>
                  )}
                </div>
                <p style={{ fontSize: "10px", color: "#c2662d", marginTop: "10px" }}>Energy is an estimate from your profile — Apple Health metrics will be used when connected.</p>
              </div>
            )}
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "24px" }}>Your feedback trains the AI coach.</p>
            {ratingKeys.map(({ key, label }) => (
              <div key={key} style={{ marginBottom: "20px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                  <label style={{ color: "#6b7280", fontSize: "13px" }}>{label}</label>
                  <span style={{ color: "#F28500", fontSize: "13px", fontWeight: "500" }}>{(feedback as Record<string, unknown>)[key] as number}/5</span>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  {[1,2,3,4,5].map(n => (
                    <button key={n} onClick={() => setFeedback(prev => ({ ...prev, [key]: n }))}
                      style={{ flex: 1, padding: "12px 0", border: "1px solid", borderColor: (feedback as Record<string, unknown>)[key] === n ? "#F28500" : "#e5e7eb", background: (feedback as Record<string, unknown>)[key] === n ? "#F28500" : "transparent", color: (feedback as Record<string, unknown>)[key] === n ? "#fff" : "#6b7280", borderRadius: "6px", fontSize: "14px", cursor: "pointer" }}>{n}</button>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", color: "#6b7280", fontSize: "13px", marginBottom: "8px" }}>Notes (optional)</label>
              <textarea value={feedback.notes} onChange={e => setFeedback(prev => ({ ...prev, notes: e.target.value }))} placeholder="How did the session feel?" rows={3}
                style={{ width: "100%", background: "#fafafa", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "10px 12px", outline: "none", resize: "vertical" }} />
            </div>
            <button onClick={submitFeedback} disabled={saving} style={{ width: "100%", padding: "16px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: "600", cursor: "pointer", marginBottom: "12px" }}>
              {saving ? "Saving..." : "Save feedback"}
            </button>
            <button onClick={() => router.push("/today")} style={{ width: "100%", padding: "12px", background: "transparent", color: "#9ca3af", border: "1px solid #e5e7eb", borderRadius: "8px", fontSize: "14px", cursor: "pointer" }}>Skip</button>
          </>
        ) : (
          <>
            {paused && (
              <div style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "8px", padding: "10px 14px", marginBottom: "12px", color: "#dc2626", fontSize: "13px", fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>⏸ Paused — timer stopped</span>
                <button onClick={togglePause} style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", fontSize: "12px", fontWeight: 700, cursor: "pointer" }}>Resume</button>
              </div>
            )}
            {timerOn && (
              <div style={{ marginBottom: "14px" }}>
                <button onClick={() => setShowTimer((v) => !v)} style={{ background: "transparent", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "8px 12px", fontSize: "13px", color: "#4169E1", fontWeight: 600, cursor: "pointer", marginBottom: showTimer ? "10px" : 0 }}>
                  {showTimer ? "Hide" : "Show"} round timer ⏱
                </button>
                {showTimer && <RoundTimer initial={timerInitial} />}
              </div>
            )}
            {/* Section tabs — switching only changes what's shown; timers keep running. */}
            {sections.length > 1 && (
              <div style={{ display: "flex", gap: "6px", overflowX: "auto", marginBottom: "14px", paddingBottom: "4px" }}>
                {sections.map((s, i) => {
                  const rem = countRemainingIn(s.exercises);
                  const active = i === currentTab;
                  return (
                    <button key={s.key} onClick={() => selectTab(i)}
                      style={{ flexShrink: 0, padding: "8px 12px", borderRadius: "999px", border: "1px solid", borderColor: active ? "#F28500" : "#e5e7eb", background: active ? "#F28500" : "#fff", color: active ? "#fff" : "#374151", fontSize: "12px", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                      {s.label} {rem === 0 ? "✓" : `· ${rem}`}
                    </button>
                  );
                })}
              </div>
            )}
            {sections[currentTab] && renderSection(sections[currentTab])}
            {error && <p style={{ color: "#dc2626", fontSize: "13px", marginBottom: "12px" }}>{error}</p>}
            {currentTab < sections.length - 1 ? (
              <button onClick={() => selectTab(currentTab + 1)} style={{ width: "100%", padding: "16px", background: "#4169E1", color: "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: 600, cursor: "pointer" }}>
                Next section →
              </button>
            ) : (
              <button onClick={attemptFinish} disabled={saving} style={{ width: "100%", padding: "16px", background: saving ? "#f3f4f6" : "#F28500", color: saving ? "#9ca3af" : "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: "600", cursor: saving ? "not-allowed" : "pointer" }}>
                {saving ? "Saving..." : "End workout"}
              </button>
            )}
          </>
        )}
      </div>

      {/* Confirm finishing with sets remaining */}
      {confirmStop && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 40, padding: "20px" }}>
          <div style={{ background: "#fff", borderRadius: "12px", padding: "24px", maxWidth: "340px", width: "100%" }}>
            <h2 style={{ fontSize: "16px", fontWeight: 700, color: "#111827", marginBottom: "8px" }}>Finish with sets remaining?</h2>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px", lineHeight: 1.6 }}>
              You still have {remainingSets()} set{remainingSets() === 1 ? "" : "s"} not logged. Finishing now stops the session and saves only what you completed.
            </p>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setConfirmStop(false)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #d1d5db", borderRadius: "8px", color: "#6b7280", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>Keep going</button>
              <button onClick={doFinish} disabled={saving} style={{ flex: 1, padding: "12px", background: "#dc2626", color: "#fff", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}>Finish anyway</button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm jumping ahead with the current section unfinished */}
      {pendingTab !== null && sections[currentTab] && sections[pendingTab] && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 40, padding: "20px" }}>
          <div style={{ background: "#fff", borderRadius: "12px", padding: "24px", maxWidth: "340px", width: "100%" }}>
            <h2 style={{ fontSize: "16px", fontWeight: 700, color: "#111827", marginBottom: "8px" }}>Move on to {sections[pendingTab].label}?</h2>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px", lineHeight: 1.6 }}>
              You still have {countRemainingIn(sections[currentTab].exercises)} set{countRemainingIn(sections[currentTab].exercises) === 1 ? "" : "s"} to log in {sections[currentTab].label}.
            </p>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setPendingTab(null)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #d1d5db", borderRadius: "8px", color: "#6b7280", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>Keep going</button>
              <button onClick={() => { setActiveTab(pendingTab); setPendingTab(null); }} style={{ flex: 1, padding: "12px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}>Move on</button>
            </div>
          </div>
        </div>
      )}

      {/* Rest timer banner */}
      {rest && !showFeedback && (
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#111827", color: "#fff", padding: "14px 20px", boxShadow: "0 -8px 24px rgba(0,0,0,0.15)", zIndex: 20 }}>
          <div style={{ maxWidth: "640px", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <div>
              <div style={{ fontSize: "11px", color: "#9ca3af", letterSpacing: "0.06em" }}>REST</div>
              <div style={{ fontSize: "26px", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{formatTime(rest.remaining)}</div>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => adjustRest(-15)} style={restBtn}>−15s</button>
              <button onClick={() => adjustRest(15)} style={restBtn}>+15s</button>
              <button onClick={() => setRest(null)} style={{ ...restBtn, background: "#F28500", border: "1px solid #F28500" }}>Skip</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const stepBtn: React.CSSProperties = { background: "#fff", border: "1px solid #d1d5db", borderRadius: "6px", color: "#6b7280", width: "24px", height: "24px", fontSize: "14px", lineHeight: 1, cursor: "pointer", padding: 0 };
const restBtn: React.CSSProperties = { background: "transparent", border: "1px solid rgba(255,255,255,0.3)", borderRadius: "8px", color: "#fff", fontSize: "13px", fontWeight: 600, padding: "10px 14px", cursor: "pointer" };

export default function LogWorkoutPage() {
  return <Suspense><LogWorkoutInner /></Suspense>;
}
