"use client";
import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { primeAudio, playRestStart, playRestEnd } from "@/lib/sound";
import RoundTimer, { type TimerConfig } from "@/components/app/RoundTimer";
import AmrapTimer from "@/components/app/AmrapTimer";
import { estimateEnergyKJ, estimateDistanceKm } from "@/lib/energy";
import { useWakeLock } from "@/lib/useWakeLock";

type Exercise = { id: string; name: string; role: string | null; sectionId: string | null; order?: number; sets: number; warmupSets: number | null; reps: string; loadTarget: number | null; restSeconds: number | null; supersetGroup: string | null; library: { instructions: string | null; videoUrl: string | null; category: string | null; equipment: string | null; muscleGroup: string | null } | null; };
type SessionSection = { id: string; name: string; type: string; timeCapSeconds: number | null; workSeconds: number | null; restSeconds: number | null; setsPerRound: number | null; roundRestSeconds: number | null; rounds: number | null; order: number };
type Section = { key: string; label: string; type?: string; timeCapSeconds?: number | null; workSeconds?: number | null; restSeconds?: number | null; setsPerRound?: number | null; roundRestSeconds?: number | null; rounds?: number | null; exercises: Exercise[] };
type Session = { id: string; name: string; exercises: Exercise[]; sections?: SessionSection[] };
type SetEntry = { reps: string; load: string; done: boolean; warmup: boolean; };
type LastSet = { setNumber: number; reps: number; load: number };
type Feedback = { energy: number; sleep: number; soreness: number; motivation: number; difficulty: number; notes: string; };
type Rest = { exId: string; remaining: number; total: number };
type LibraryPick = { id: string; name: string; muscleGroup?: string | null; equipment?: string | null };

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

// Prefer explicit (freestyle/program) sections; fall back to derived grouping.
function sectionsFromSession(session: Session): Section[] {
  if (session.sections && session.sections.length > 0) {
    const byId = new Map<string, Exercise[]>();
    for (const ex of session.exercises) {
      const k = ex.sectionId ?? "__none";
      const arr = byId.get(k) ?? [];
      arr.push(ex);
      byId.set(k, arr);
    }
    return [...session.sections].sort((a, b) => a.order - b.order).map((s) => ({
      key: s.id, label: s.name, type: s.type,
      timeCapSeconds: s.timeCapSeconds, workSeconds: s.workSeconds, restSeconds: s.restSeconds,
      setsPerRound: s.setsPerRound, roundRestSeconds: s.roundRestSeconds, rounds: s.rounds,
      exercises: (byId.get(s.id) ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    }));
  }
  return buildSections(session.exercises);
}

function roleBadge(role: string | null): { text: string; color: string } | null {
  if (role === "warmup") return { text: "Warm-up", color: "#4169E1" };
  if (role === "core") return { text: "Core lift", color: "#F28500" };
  return null;
}

const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: "Barbell", dumbbell: "Dumbbells", kettlebell: "Kettlebell",
  cable: "Cable", machine: "Machine", bands: "Resistance bands",
  bodyweight: "Bodyweight", trapbar: "Trap bar", ezbar: "EZ bar",
  ez_bar: "EZ bar", plate: "Plates",
};

function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Distinct, human-readable equipment used across a session's exercises. */
function equipmentSummary(exs: Exercise[]): string[] {
  const seen = new Set<string>();
  for (const ex of exs) {
    const eq = ex.library?.equipment;
    if (eq) seen.add(EQUIPMENT_LABELS[eq] ?? titleCase(eq));
  }
  return [...seen].sort();
}

/** A concise focus line from the muscle groups worked, capped at 20 words. */
function focusSummary(exs: Exercise[]): string {
  const order: string[] = [];
  const seen = new Set<string>();
  for (const ex of exs) {
    if (ex.role === "warmup") continue; // warm-ups don't define the focus
    const m = ex.library?.muscleGroup;
    if (m && !seen.has(m)) { seen.add(m); order.push(m); }
  }
  if (order.length === 0) return "";
  const labels = order.map((m) => titleCase(m).toLowerCase());
  const phrase = labels.length === 1
    ? labels[0]
    : `${labels.slice(0, -1).join(", ")} & ${labels[labels.length - 1]}`;
  const text = `Targets ${phrase}.`;
  const words = text.split(/\s+/);
  return words.length <= 20 ? text : words.slice(0, 20).join(" ") + "…";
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
  // Exercise ids whose embedded video has been clicked to play (facade → iframe).
  const [videoPlaying, setVideoPlaying] = useState<Set<string>>(new Set());

  // Start splash + 5s countdown; completion summary; stop confirmation.
  const [started, setStarted] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  // When set, the "complete this session?" splash is shown; the string is where
  // the user was trying to navigate (used if they choose to leave anyway).
  const [pendingLeave, setPendingLeave] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ volume: number; sets: number; duration: number; energyKJ: number; distanceKm: number } | null>(null);
  const [profile, setProfile] = useState<{ sex: string | null; bodyweightKg: number | null } | null>(null);
  // Section tabs (does not affect timers). pendingTab holds a forward-jump awaiting confirmation.
  const [activeTab, setActiveTab] = useState(0);
  const [pendingTab, setPendingTab] = useState<number | null>(null);
  // AMRAP/interval sections: completed-round counter + per-exercise reps/load.
  const [roundsBySection, setRoundsBySection] = useState<Record<string, number>>({});
  const [roundEx, setRoundEx] = useState<Record<string, { reps: string; load: string }>>({});
  // AMRAP/interval sections mark complete when their timer finishes (or manually).
  const [sectionDone, setSectionDone] = useState<Record<string, boolean>>({});

  // Client-side supersets created mid-workout (session-local — not persisted to
  // the program). groupId -> ordered exercise ids performed back-to-back.
  const [supersetGroups, setSupersetGroups] = useState<Record<string, string[]>>({});
  const groupSeq = useRef(0);
  // Library picker (for adding a superset partner from the catalogue).
  const [pickerFor, setPickerFor] = useState<string | null>(null); // exId we're pairing with
  const [pickerMode, setPickerMode] = useState<"session" | "library">("session");
  const [library, setLibrary] = useState<LibraryPick[] | null>(null);
  const [librarySearch, setLibrarySearch] = useState("");
  const [busyAdd, setBusyAdd] = useState(false);
  // Exercises pulled in from the library this session — the only ones that show
  // a remove control (program exercises can't be deleted mid-workout).
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!sessionId) { router.push("/today"); return; }
    // Fetch the session template and the user's last recorded sets together, so
    // prefill can prefer last performance over the program target.
    Promise.all([
      fetch("/api/sessions/" + sessionId).then(res => (res.ok ? res.json() : null)),
      fetch(`/api/sessions/${sessionId}/last-sets`)
        .then(res => (res.ok ? res.json() : { lastByExercise: {} }))
        .catch(() => ({ lastByExercise: {} })),
    ]).then(([data, last]) => {
      if (!data) { router.push("/today"); return; }
      setSession(data);
      const lastByExercise: Record<string, LastSet[]> = last?.lastByExercise ?? {};
      const init: Record<string, SetEntry[]> = {};
      const restInit: Record<string, number> = {};
      const roundExInit: Record<string, { reps: string; load: string }> = {};
      data.exercises.forEach((ex: Exercise) => {
        const progReps = ex.reps.split("-")[0];
        const progLoad = ex.loadTarget?.toString() || "";
        // Warm-ups are always program-based (history only records working sets).
        const warm: SetEntry[] = Array.from({ length: ex.warmupSets ?? 0 }, () => ({ reps: progReps, load: "", done: false, warmup: true }));
        // Working sets: prefill from last recorded performance when we have it
        // (Rule 2 — carries forward any weight the user added last time),
        // otherwise from the program (Rule 1 — first time this exercise runs).
        const recorded = lastByExercise[ex.id];
        const main: SetEntry[] = Array.from({ length: ex.sets }, (_, i) => {
          if (recorded && recorded.length) {
            const r = recorded[Math.min(i, recorded.length - 1)];
            return { reps: String(r.reps), load: r.load ? String(r.load) : "", done: false, warmup: false };
          }
          return { reps: progReps, load: progLoad, done: false, warmup: false };
        });
        init[ex.id] = [...warm, ...main];
        restInit[ex.id] = ex.restSeconds ?? DEFAULT_REST;
        roundExInit[ex.id] = { reps: progReps, load: progLoad };
      });
      setSets(init);
      setRestByExercise(restInit);
      setRoundEx(roundExInit);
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

  // A session is "in progress" once it's started and before the completion
  // screen. While in progress we don't let the user silently walk away.
  const inProgress = started && !showFeedback;

  // Keep the screen awake from the start countdown until the session ends, so
  // the phone locking mid-set doesn't stall the rest/round timers. Held through
  // a pause too — the user is still mid-session and expects to come back to it.
  useWakeLock(countdown !== null || inProgress);

  // Guard against abandoning an in-progress session. In-app navigation (the
  // Back button) and the browser back gesture surface the "complete this
  // session?" splash; a tab close / refresh gets the browser's native warning
  // (we can't render our own UI during an unload).
  useEffect(() => {
    if (!inProgress) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    // Push a sentinel entry so the first Back pops back onto this page; we then
    // re-push it and show the splash instead of actually leaving.
    window.history.pushState(null, "", window.location.href);
    const onPopState = () => {
      window.history.pushState(null, "", window.location.href);
      setPendingLeave("/today");
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [inProgress]);

  // Navigate away, unless a session is underway — then prompt to complete first.
  function guardedLeave(dest: string) {
    if (inProgress) { setPendingLeave(dest); return; }
    router.push(dest);
  }
  // Abandon the session without logging anything and go where the user intended.
  function leaveWithoutSaving() {
    const dest = pendingLeave ?? "/today";
    setPendingLeave(null);
    router.push(dest);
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
    setSets(prev => {
      const arr = prev[exId] || [];
      // Rule 3: for weightless exercises (no load on any working set), editing
      // round 1's reps carries down to later rounds that are still mirroring it
      // (unticked and unchanged from the old round-1 value). Once a later round
      // is edited by hand it diverges and stops mirroring.
      const working = arr.filter(s => !s.warmup);
      const weightless = working.length > 0 && working.every(s => !s.load);
      const firstWorking = arr.findIndex(s => !s.warmup);
      const propagate = field === "reps" && weightless && i === firstWorking;
      const prevReps = arr[i]?.reps;
      const next = arr.map((s, j) => {
        if (j === i) return { ...s, [field]: val };
        if (propagate && j > i && !s.warmup && !s.done && s.reps === prevReps) return { ...s, reps: val };
        return s;
      });
      return { ...prev, [exId]: next };
    });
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

  // Append one working set to each of the given exercises (a "round" for a
  // superset; a single set for a lone exercise), pre-filled from the last set.
  function addRound(exIds: string[]) {
    setSets(prev => {
      const next = { ...prev };
      for (const exId of exIds) {
        const arr = prev[exId] || [];
        const lastWork = [...arr].reverse().find(s => !s.warmup);
        next[exId] = [...arr, { reps: lastWork?.reps ?? "", load: lastWork?.load ?? "", done: false, warmup: false }];
      }
      return next;
    });
  }

  // Remove one set from an exercise. Keeps at least one set so an exercise is
  // never left empty (use the exercise-level "Remove" for library-added ones).
  function removeSet(exId: string, i: number) {
    setSets(prev => {
      const arr = prev[exId] || [];
      if (arr.length <= 1) return prev;
      return { ...prev, [exId]: arr.filter((_, j) => j !== i) };
    });
  }

  // Whole-exercise logging: set every working set of the given exercises done
  // (or not), starting a rest when marking complete.
  function completeExercises(exIds: string[], done: boolean) {
    setSets(prev => {
      const next = { ...prev };
      for (const id of exIds) next[id] = (prev[id] || []).map(s => (s.warmup ? s : { ...s, done }));
      return next;
    });
    if (done && exIds.length) {
      primeAudio();
      const total = restByExercise[exIds[0]] ?? DEFAULT_REST;
      if (total > 0) { playRestStart(); setRest({ exId: exIds[0], remaining: total, total }); }
    }
  }
  const allWorkingDone = (exIds: string[]) =>
    exIds.length > 0 && exIds.every(id => {
      const w = (sets[id] || []).filter(s => !s.warmup);
      return w.length > 0 && w.every(s => s.done);
    });
  // "Log all & next": mark any remaining un-ticked working sets done, then bring
  // the next exercise/superset block into view. exIds[0] anchors the current
  // block (see the id={`wb-…`} on each rendered block).
  function logAllAndNext(exIds: string[]) {
    completeExercises(exIds, true);
    if (typeof document === "undefined" || !exIds.length) return;
    const cur = document.getElementById(`wb-${exIds[0]}`);
    let next = cur?.nextElementSibling as HTMLElement | null;
    while (next && !next.hasAttribute("data-workout-block")) next = next.nextElementSibling as HTMLElement | null;
    (next ?? cur)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Client-side superset grouping (session-local).
  function groupIdOf(exId: string): string | null {
    for (const [gid, ids] of Object.entries(supersetGroups)) if (ids.includes(exId)) return gid;
    return null;
  }
  // Group two exercises into a superset. Merges into an existing group if either
  // is already grouped, so you can keep adding partners (3+, a circuit). The
  // group's first id is the anchor — it decides where the block renders.
  function makeSuperset(aId: string, bId: string) {
    setSupersetGroups(prev => {
      const found = Object.entries(prev).find(([, ids]) => ids.includes(aId) || ids.includes(bId));
      if (found) {
        const [gid, ids] = found;
        return { ...prev, [gid]: Array.from(new Set([...ids, aId, bId])) };
      }
      return { ...prev, [`g${groupSeq.current++}`]: [aId, bId] };
    });
    // Keep the picker open so more exercises can be added to the superset.
  }
  function ungroup(gid: string) {
    setSupersetGroups(prev => { const n = { ...prev }; delete n[gid]; return n; });
  }

  async function openPicker(exId: string) {
    setPickerFor(exId);
    setPickerMode("session");
    setLibrarySearch("");
    if (!library) {
      const res = await fetch("/api/library");
      if (res.ok) { const d = await res.json().catch(() => ({})); setLibrary(d.exercises ?? []); }
    }
  }

  // Pull a new exercise from the library and superset it with the target. Note:
  // this creates a real Exercise row on the session (needed to log it).
  async function addLibraryPartner(targetExId: string, lib: LibraryPick) {
    if (!session) return;
    setBusyAdd(true); setError(null);
    const target = session.exercises.find(e => e.id === targetExId);
    const res = await fetch(`/api/sessions/${session.id}/exercises`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ libraryExerciseId: lib.id, sectionId: target?.sectionId ?? null, reps: "10", sets: 3 }),
    });
    setBusyAdd(false);
    if (!res.ok) { const d = await res.json().catch(() => ({})); setError(d.error || "Could not add exercise."); return; }
    const created: Exercise = await res.json();
    setSession(prev => (prev ? { ...prev, exercises: [...prev.exercises, created] } : prev));
    setSets(prev => ({ ...prev, [created.id]: Array.from({ length: created.sets }, () => ({ reps: created.reps.split("-")[0], load: created.loadTarget?.toString() || "", done: false, warmup: false })) }));
    setRestByExercise(prev => ({ ...prev, [created.id]: created.restSeconds ?? DEFAULT_REST }));
    setAddedIds(prev => { const n = new Set(prev); n.add(created.id); return n; });
    makeSuperset(targetExId, created.id);
  }

  // Remove a mid-workout addition (the DELETE endpoint refuses if it has logged
  // sets). Drops it from the session, its sets, and any superset it was in.
  async function removeAddedExercise(exId: string) {
    if (!session) return;
    setBusyAdd(true); setError(null);
    const res = await fetch(`/api/sessions/${session.id}/exercises?exerciseId=${exId}`, { method: "DELETE" });
    setBusyAdd(false);
    if (!res.ok) { const d = await res.json().catch(() => ({})); setError(d.error || "Could not remove exercise."); return; }
    setSession(prev => (prev ? { ...prev, exercises: prev.exercises.filter(e => e.id !== exId) } : prev));
    setSets(prev => { const n = { ...prev }; delete n[exId]; return n; });
    setSupersetGroups(prev => {
      const n: Record<string, string[]> = {};
      for (const [gid, ids] of Object.entries(prev)) {
        const kept = ids.filter(id => id !== exId);
        if (kept.length >= 2) n[gid] = kept; // a group of 1 dissolves back to a single card
      }
      return n;
    });
    setAddedIds(prev => { const n = new Set(prev); n.delete(exId); return n; });
  }

  const isRoundsType = (t?: string) => t === "amrap" || t === "interval";

  // Working (non-warm-up) sets not yet ticked done. Rounds sections are "done"
  // when their timer finished or the user marked them complete.
  function remainingInSection(sec: Section): number {
    if (isRoundsType(sec.type)) return sectionDone[sec.key] ? 0 : 1;
    return sec.exercises.reduce((a, ex) => a + (sets[ex.id] || []).filter((s) => !s.warmup && !s.done).length, 0);
  }
  function remainingSets(): number {
    if (!session) return 0;
    return sectionsFromSession(session).reduce((a, sec) => a + remainingInSection(sec), 0);
  }

  function attemptFinish() {
    if (remainingSets() > 0) { setConfirmStop(true); return; }
    doFinish();
  }

  async function doFinish() {
    if (!session) return;
    setConfirmStop(false);
    setSaving(true); setError(null);
    // Build the logged sets per section: rounds sections expand roundsCompleted ×
    // exercises; other sections use the ticked working sets.
    const allSets: { exerciseId: string; setNumber: number; reps: number; load: number }[] = [];
    for (const sec of sectionsFromSession(session)) {
      if (isRoundsType(sec.type)) {
        const r = sec.type === "interval" ? (sec.rounds ?? 0) : (roundsBySection[sec.key] ?? 0);
        for (const ex of sec.exercises) {
          const inp = roundEx[ex.id] ?? { reps: ex.reps, load: ex.loadTarget?.toString() ?? "" };
          for (let i = 1; i <= r; i++) allSets.push({ exerciseId: ex.id, setNumber: i, reps: parseInt(inp.reps) || 0, load: parseFloat(inp.load) || 0 });
        }
      } else {
        for (const ex of sec.exercises) {
          (sets[ex.id] || []).filter((s) => s.done && !s.warmup).forEach((s, idx) =>
            allSets.push({ exerciseId: ex.id, setNumber: idx + 1, reps: parseInt(s.reps) || 0, load: parseFloat(s.load) || 0 }));
        }
      }
    }
    const durationSeconds = liveDurationSeconds();
    const volume = allSets.reduce((a, s) => a + s.reps * s.load, 0);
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

  // Prominent, reusable exercise instructions + video, shown on every exercise
  // layout (single exercises and every member of a superset). A real YouTube
  // video embeds as a click-to-play object — a thumbnail facade that swaps in
  // the player iframe only once tapped (cheap when a superset shows several).
  // Non-embeddable links (e.g. a legacy search URL) fall back to a "Watch
  // video" link.
  function infoBlock(ex: Exercise) {
    const open = infoOpen === ex.id;
    const instr = ex.library?.instructions;
    const video = ex.library?.videoUrl;
    const ytId = youTubeId(video);
    const playing = videoPlaying.has(ex.id);
    if (!instr && !video) {
      return <p style={{ fontSize: "11px", color: "#9ca3af", margin: "0 2px 10px" }}>No instructions recorded for this exercise.</p>;
    }
    return (
      <div style={{ marginBottom: "10px" }}>
        {video && ytId && (
          <div style={{ position: "relative", width: "100%", paddingBottom: "56.25%", height: 0, borderRadius: "8px", overflow: "hidden", marginBottom: "8px", background: "#000" }}>
            {playing ? (
              <iframe
                src={`https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1`}
                title={`${ex.name} — how to perform`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
              />
            ) : (
              <button
                onClick={() => setVideoPlaying(prev => new Set(prev).add(ex.id))}
                title={`Play ${ex.name} video`}
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, cursor: "pointer", padding: 0, backgroundImage: `url(https://img.youtube.com/vi/${ytId}/hqdefault.jpg)`, backgroundSize: "cover", backgroundPosition: "center", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "54px", height: "54px", borderRadius: "999px", background: "rgba(242,133,0,0.92)", color: "#fff", fontSize: "22px", boxShadow: "0 2px 10px rgba(0,0,0,0.35)" }}>▶</span>
              </button>
            )}
          </div>
        )}
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
          {video && !ytId && <a href={video} target="_blank" rel="noreferrer" style={videoPill}>▶ Watch video</a>}
          {instr && <button onClick={() => setInfoOpen(open ? null : ex.id)} style={howtoPill}>{open ? "Hide how-to ▲" : "ⓘ How to perform ▼"}</button>}
        </div>
        {instr && !open && (
          <p style={{ fontSize: "12px", color: "#6b7280", lineHeight: 1.5, margin: "6px 2px 0", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{instr}</p>
        )}
        {instr && open && (
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "12px", marginTop: "8px" }}>
            <p style={{ fontSize: "13px", color: "#374151", lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap" }}>{instr}</p>
            {!video && <div style={{ marginTop: "10px", background: "#f3f4f6", border: "1px dashed #d1d5db", borderRadius: "6px", padding: "8px 12px", fontSize: "12px", color: "#9ca3af" }}>🎥 No video available for this exercise</div>}
          </div>
        )}
      </div>
    );
  }

  function renderExerciseCard(ex: Exercise) {
    const badge = roleBadge(ex.role);
    const arr = sets[ex.id] || [];
    const working = arr.filter(s => !s.warmup);
    const allDone = working.length > 0 && working.every(s => s.done);
    let wi = 0, mi = 0;
    return (
      <div key={ex.id} id={`wb-${ex.id}`} data-workout-block style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px", marginBottom: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flexWrap: "wrap" }}>
            {badge && <span style={{ fontSize: "10px", fontWeight: 700, color: badge.color, border: `1px solid ${badge.color}`, borderRadius: "4px", padding: "1px 6px", textTransform: "uppercase", letterSpacing: "0.04em" }}>{badge.text}</span>}
            <h3 style={{ color: "#111827", fontSize: "15px", fontWeight: 600 }}>{ex.name}</h3>
            {addedIds.has(ex.id) && <button onClick={() => removeAddedExercise(ex.id)} disabled={busyAdd} title="Remove this added exercise" style={removeBtn}>✕ Remove</button>}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }} title="Rest between sets">
            <span style={{ color: "#9ca3af", fontSize: "11px" }}>REST</span>
            <button onClick={() => setExerciseRest(ex.id, (restByExercise[ex.id] ?? DEFAULT_REST) - 15)} style={stepBtn}>−</button>
            <span style={{ color: "#374151", fontSize: "13px", fontVariantNumeric: "tabular-nums", minWidth: "42px", textAlign: "center" }}>{formatTime(restByExercise[ex.id] ?? DEFAULT_REST)}</span>
            <button onClick={() => setExerciseRest(ex.id, (restByExercise[ex.id] ?? DEFAULT_REST) + 15)} style={stepBtn}>+</button>
          </div>
        </div>

        {infoBlock(ex)}

        <div style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px 28px", gap: "6px", marginBottom: "6px" }}>
          <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>SET</div>
          <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>REPS</div>
          <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>KG</div>
          <div></div>
          <div></div>
        </div>
        {arr.map((set, idx) => {
          const label = set.warmup ? `W${++wi}` : `${++mi}`;
          const numColor = set.done ? "#F28500" : set.warmup ? "#4169E1" : "#9ca3af";
          return (
            <div key={idx} style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px 28px", gap: "6px", marginBottom: "6px", alignItems: "center", background: set.warmup ? "rgba(65,105,225,0.05)" : "transparent", borderRadius: "6px" }}>
              <div style={{ color: numColor, fontSize: "13px", textAlign: "center", fontWeight: "500" }} title={set.warmup ? "Warm-up set" : "Working set"}>{label}</div>
              <input value={set.reps} onChange={e => updateSet(ex.id, idx, "reps", e.target.value)} style={{ background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
              <input value={set.load} onChange={e => updateSet(ex.id, idx, "load", e.target.value)} placeholder="0" style={{ background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
              <button onClick={() => toggleSet(ex.id, idx)} title="Tick when this set is done" style={{ background: set.done ? "#F28500" : "transparent", border: "1px solid " + (set.done ? "#F28500" : "#e5e7eb"), borderRadius: "6px", width: "36px", height: "36px", cursor: "pointer", fontSize: "14px", color: set.done ? "#fff" : "transparent" }}>{set.done ? "✓" : ""}</button>
              <button onClick={() => removeSet(ex.id, idx)} disabled={arr.length <= 1} title="Remove this set" aria-label="Remove set" style={setDelBtn(arr.length <= 1)}>✕</button>
            </div>
          );
        })}

        <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
          <button onClick={() => addRound([ex.id])} style={addBtn}>＋ Add set</button>
          {!groupIdOf(ex.id) && <button onClick={() => openPicker(ex.id)} style={addBtn}>⇄ Superset</button>}
          <button onClick={() => logAllAndNext([ex.id])} style={completeBtn(allDone)}>
            {allDone ? "Next exercise ↓" : "✓ Log all & next"}
          </button>
        </div>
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

  const sections = session ? sectionsFromSession(session) : [];
  const focusLine = session ? focusSummary(session.exercises) : "";
  const equipmentList = session ? equipmentSummary(session.exercises) : [];
  const currentTab = Math.min(activeTab, Math.max(0, sections.length - 1));
  const selectTab = (i: number) => {
    // Prompt when jumping ahead while the current section still has sets to log.
    if (i > currentTab && sections[currentTab] && remainingInSection(sections[currentTab]) > 0) {
      setPendingTab(i);
      return;
    }
    setActiveTab(i);
  };

  function renderRoundsSection(s: Section) {
    const done = roundsBySection[s.key] ?? 0;
    const setRounds = (n: number) => setRoundsBySection((p) => ({ ...p, [s.key]: Math.max(0, n) }));
    const header = s.type === "amrap"
      ? `AMRAP${s.timeCapSeconds ? ` · ${Math.round(s.timeCapSeconds / 60)} min cap` : ""} — as many rounds as possible`
      : `Interval · ${s.workSeconds ?? 0}s work / ${s.restSeconds ?? 0}s rest · ${s.setsPerRound ?? 1} set${(s.setsPerRound ?? 1) === 1 ? "" : "s"} × ${s.rounds ?? 0} round${(s.rounds ?? 0) === 1 ? "" : "s"}`;
    return (
      <div style={{ border: "1px solid #16a34a", borderRadius: "10px", padding: "12px", marginBottom: "12px", background: "rgba(22,163,74,0.04)" }}>
        <div style={{ fontSize: "11px", fontWeight: 700, color: "#16a34a", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "10px" }}>{header}</div>
        {s.type === "amrap" && (s.timeCapSeconds ?? 0) > 0 && (
          <AmrapTimer seconds={s.timeCapSeconds ?? 0} onComplete={() => setSectionDone((p) => ({ ...p, [s.key]: true }))} />
        )}
        {s.type === "interval" && (
          <div style={{ marginBottom: "10px" }}>
            <RoundTimer initial={{ work: s.workSeconds ?? 40, rest: s.restSeconds ?? 20, sets: s.setsPerRound ?? 1, rounds: s.rounds ?? 5, roundRest: s.roundRestSeconds ?? 0 }}
              onComplete={() => setSectionDone((p) => ({ ...p, [s.key]: true }))} />
          </div>
        )}
        {/* Completion — auto-set when the timer finishes; tap to override. */}
        <button onClick={() => setSectionDone((p) => ({ ...p, [s.key]: !p[s.key] }))}
          style={{ width: "100%", padding: "10px", marginBottom: "10px", borderRadius: "8px", fontSize: "13px", fontWeight: 700, cursor: "pointer",
            border: "1px solid " + (sectionDone[s.key] ? "#16a34a" : "#d1d5db"),
            background: sectionDone[s.key] ? "#16a34a" : "transparent",
            color: sectionDone[s.key] ? "#fff" : "#6b7280" }}>
          {sectionDone[s.key] ? "✓ Section complete — tap to undo" : "Mark section complete"}
        </button>
        {/* Rounds-completed counter is only for AMRAP (interval runs a fixed number of rounds). */}
        {s.type === "amrap" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#fff", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "10px 14px", marginBottom: "10px" }}>
            <span style={{ fontSize: "13px", color: "#374151", fontWeight: 600 }}>Rounds completed</span>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button onClick={() => setRounds(done - 1)} style={{ ...stepBtn, width: "30px", height: "30px", fontSize: "18px" }}>−</button>
              <span style={{ fontSize: "22px", fontWeight: 700, color: "#16a34a", minWidth: "28px", textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{done}</span>
              <button onClick={() => setRounds(done + 1)} style={{ ...stepBtn, width: "30px", height: "30px", fontSize: "18px" }}>+</button>
            </div>
          </div>
        )}
        {/* Per-round exercise prescription (editable reps/load) + instructions */}
        {s.exercises.map((ex) => {
          const inp = roundEx[ex.id] ?? { reps: ex.reps, load: ex.loadTarget?.toString() ?? "" };
          return (
            <div key={ex.id} style={{ padding: "8px 0", borderBottom: "1px solid #eef0f2" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ flex: 1, fontSize: "13px", fontWeight: 600, color: "#111827" }}>{ex.name}</span>
                <input value={inp.reps} onChange={(e) => setRoundEx((p) => ({ ...p, [ex.id]: { ...inp, reps: e.target.value } }))} title="Reps per round" style={{ width: "56px", padding: "6px 8px", border: "1px solid #e5e7eb", borderRadius: "6px", fontSize: "13px", textAlign: "center" }} />
                <input value={inp.load} onChange={(e) => setRoundEx((p) => ({ ...p, [ex.id]: { ...inp, load: e.target.value } }))} placeholder="kg" title="Load" style={{ width: "56px", padding: "6px 8px", border: "1px solid #e5e7eb", borderRadius: "6px", fontSize: "13px", textAlign: "center" }} />
              </div>
              <div style={{ marginTop: "6px" }}>{infoBlock(ex)}</div>
            </div>
          );
        })}
      </div>
    );
  }

  // Superset: interleave by round — set 1 of every exercise (in order), then set 2, …
  function renderSupersetRounds(s: Section, clientGroupId?: string) {
    const maxLen = Math.max(0, ...s.exercises.map((ex) => (sets[ex.id] || []).length));
    const exIds = s.exercises.map((e) => e.id);
    const done = allWorkingDone(exIds);
    return (
      <div id={`wb-${exIds[0]}`} data-workout-block style={{ border: "1px solid #4169E1", borderRadius: "10px", padding: "10px", marginBottom: "12px", background: "rgba(65,105,225,0.04)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", padding: "2px 4px 8px" }}>
          <div style={{ fontSize: "11px", fontWeight: 700, color: "#4169E1", textTransform: "uppercase", letterSpacing: "0.06em" }}>
            {clientGroupId ? "Superset" : s.label} · one set of each in order, then repeat
          </div>
          {clientGroupId && <button onClick={() => ungroup(clientGroupId)} title="Split back into separate exercises" style={{ background: "transparent", border: "1px solid #d1d5db", borderRadius: "6px", color: "#6b7280", fontSize: "11px", padding: "3px 8px", cursor: "pointer", flexShrink: 0 }}>Ungroup</button>}
        </div>

        {/* Prominent instructions / video for each exercise in the superset,
            with a per-exercise "add set" (grows just this movement — "Add round"
            below grows every movement in the block together). */}
        {s.exercises.map((ex) => (
          <div key={`vi-${ex.id}`} style={{ padding: "0 2px 4px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "2px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "#111827" }}>{ex.name}</span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                <button onClick={() => addRound([ex.id])} title={`Add a set of ${ex.name} only`} style={{ ...addBtn, fontSize: "11px", padding: "3px 8px" }}>＋ Set</button>
                {addedIds.has(ex.id) && <button onClick={() => removeAddedExercise(ex.id)} disabled={busyAdd} title="Remove this added exercise" style={removeBtn}>✕ Remove</button>}
              </div>
            </div>
            {infoBlock(ex)}
          </div>
        ))}

        {Array.from({ length: maxLen }, (_, i) => (
          <div key={i} style={{ marginBottom: "10px" }}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#4169E1", marginBottom: "4px" }}>Round {i + 1}</div>
            {s.exercises.map((ex) => {
              const set = (sets[ex.id] || [])[i];
              if (!set) return null;
              const exSetCount = (sets[ex.id] || []).length;
              return (
                <div key={ex.id} style={{ display: "grid", gridTemplateColumns: "1fr 64px 64px 36px 26px", gap: "6px", alignItems: "center", marginBottom: "5px", background: "#fff", border: "1px solid #eef0f2", borderRadius: "6px", padding: "6px 8px" }}>
                  <span style={{ fontSize: "13px", color: "#111827", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ex.name}</span>
                  <input value={set.reps} onChange={(e) => updateSet(ex.id, i, "reps", e.target.value)} title="Reps" style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "6px", fontSize: "14px", padding: "7px 6px", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
                  <input value={set.load} onChange={(e) => updateSet(ex.id, i, "load", e.target.value)} placeholder="0" title="Load (kg)" style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "6px", fontSize: "14px", padding: "7px 6px", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
                  <button onClick={() => toggleSet(ex.id, i)} title="Tick when this set is done" style={{ background: set.done ? "#F28500" : "transparent", border: "1px solid " + (set.done ? "#F28500" : "#e5e7eb"), borderRadius: "6px", width: "34px", height: "34px", cursor: "pointer", fontSize: "14px", color: set.done ? "#fff" : "transparent" }}>{set.done ? "✓" : ""}</button>
                  <button onClick={() => removeSet(ex.id, i)} disabled={exSetCount <= 1} title={`Remove this set of ${ex.name}`} aria-label="Remove set" style={setDelBtn(exSetCount <= 1)}>✕</button>
                </div>
              );
            })}
          </div>
        ))}

        <div style={{ display: "flex", gap: "8px", marginTop: "4px", flexWrap: "wrap" }}>
          <button onClick={() => addRound(exIds)} style={addBtn}>＋ Add round</button>
          <button onClick={() => openPicker(exIds[0])} style={addBtn}>＋ Add exercise</button>
          <button onClick={() => logAllAndNext(exIds)} style={completeBtn(done)}>
            {done ? "Next exercise ↓" : "✓ Log all & next"}
          </button>
        </div>
      </div>
    );
  }

  function renderSection(s: Section) {
    if (isRoundsType(s.type)) return renderRoundsSection(s);
    if (s.type === "superset" || s.key.startsWith("ss-")) return renderSupersetRounds(s);
    // Straight-sets section — render single exercises, collapsing any that the
    // athlete grouped into a client-side superset mid-workout into one block.
    // Anchor-based so a group always renders as ONE block (pulling in members
    // from anywhere in the session) and members never silently disappear: the
    // block appears at the group's first (anchor) exercise; other members are
    // hidden wherever else they'd render.
    const exById = new Map((session?.exercises ?? []).map((e) => [e.id, e]));
    const out: React.ReactNode[] = [];
    const seen = new Set<string>();
    for (const ex of s.exercises) {
      if (seen.has(ex.id)) continue;
      const gid = groupIdOf(ex.id);
      if (gid) {
        const memberIds = supersetGroups[gid] || [];
        const anchorId = memberIds[0];
        if (ex.id === anchorId) {
          const groupExs = memberIds.map((id) => exById.get(id)).filter((e): e is Exercise => !!e);
          groupExs.forEach((e) => seen.add(e.id));
          if (groupExs.length >= 2) {
            out.push(<div key={gid}>{renderSupersetRounds({ key: gid, label: "Superset", type: "superset", exercises: groupExs }, gid)}</div>);
            continue;
          }
          // Degenerate group (one member left) — fall through to a single card.
        } else {
          // Non-anchor member: rendered inside the anchor's block. Hide here.
          seen.add(ex.id);
          continue;
        }
      }
      seen.add(ex.id);
      out.push(renderExerciseCard(ex));
    }
    return out;
  }

  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#ffffff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
          <button onClick={() => guardedLeave("/today")} style={{ background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" }}>Back</button>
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
                <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: focusLine || equipmentList.length ? "14px" : "20px" }}>
                  {session?.exercises.length ?? 0} exercise{(session?.exercises.length ?? 0) === 1 ? "" : "s"} · {sections.length} section{sections.length === 1 ? "" : "s"}
                </p>

                {focusLine && (
                  <div style={{ textAlign: "left", marginBottom: "10px" }}>
                    <div style={{ fontSize: "10px", fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "3px" }}>Focus</div>
                    <p style={{ fontSize: "14px", color: "#374151", margin: 0, lineHeight: 1.4 }}>{focusLine}</p>
                  </div>
                )}

                {equipmentList.length > 0 && (
                  <div style={{ textAlign: "left", marginBottom: "20px" }}>
                    <div style={{ fontSize: "10px", fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "5px" }}>Equipment needed</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                      {equipmentList.map((eq) => (
                        <span key={eq} style={{ fontSize: "12px", fontWeight: 600, color: "#374151", background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "999px", padding: "4px 10px" }}>{eq}</span>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ textAlign: "left", marginBottom: "28px" }}>
                  {sections.map((s) => (
                    <div key={s.key} style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "12px 14px", marginBottom: "10px" }}>
                      <div style={{ fontSize: "11px", fontWeight: 700, color: "#F28500", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "6px" }}>{s.label}</div>
                      {s.exercises.map((ex) => (
                        <div key={ex.id} style={{ display: "flex", justifyContent: "space-between", gap: "10px", padding: "3px 0", fontSize: "13px" }}>
                          <span style={{ color: "#374151" }}>{ex.name}</span>
                          <span style={{ color: "#9ca3af", flexShrink: 0 }}>{isRoundsType(s.type) ? `${ex.reps} reps` : `${ex.warmupSets ? `${ex.warmupSets}+` : ""}${ex.sets}×${ex.reps}`}</span>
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
                <p style={{ fontSize: "13px", color: "#6b7280", margin: "20px auto 0", maxWidth: "320px", lineHeight: 1.5, textAlign: "center" }}>
                  ⌚ Start your watch or wearable now to track your heart rate and activity for this session.
                </p>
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
                  const rem = remainingInSection(s);
                  const active = i === currentTab;
                  const status = rem === 0 ? "✓" : isRoundsType(s.type) ? "•" : `· ${rem}`;
                  return (
                    <button key={s.key} onClick={() => selectTab(i)}
                      style={{ flexShrink: 0, padding: "8px 12px", borderRadius: "999px", border: "1px solid", borderColor: active ? "#F28500" : "#e5e7eb", background: active ? "#F28500" : "#fff", color: active ? "#fff" : "#374151", fontSize: "12px", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                      {s.label} {status}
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

      {/* Leaving mid-session — offer to complete instead of losing the session */}
      {pendingLeave !== null && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "20px" }}
          onClick={() => setPendingLeave(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: "12px", padding: "24px", maxWidth: "360px", width: "100%", textAlign: "center" }}>
            <div style={{ fontSize: "34px" }}>🏋️</div>
            <h2 style={{ fontSize: "17px", fontWeight: 700, color: "#111827", margin: "6px 0 8px" }}>Complete this session?</h2>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px", lineHeight: 1.6 }}>
              You&apos;ve started this workout but haven&apos;t finished. Do you want to log and complete it now?
            </p>
            <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
              <button onClick={() => setPendingLeave(null)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #d1d5db", borderRadius: "8px", color: "#6b7280", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>Keep training</button>
              <button onClick={() => { setPendingLeave(null); doFinish(); }} disabled={saving} style={{ flex: 1, padding: "12px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: 700, cursor: saving ? "not-allowed" : "pointer" }}>Complete session</button>
            </div>
            <button onClick={leaveWithoutSaving} style={{ width: "100%", padding: "10px", background: "transparent", border: "none", color: "#dc2626", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}>Leave without saving</button>
          </div>
        </div>
      )}

      {/* Confirm jumping ahead with the current section unfinished */}
      {pendingTab !== null && sections[currentTab] && sections[pendingTab] && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 40, padding: "20px" }}>
          <div style={{ background: "#fff", borderRadius: "12px", padding: "24px", maxWidth: "340px", width: "100%" }}>
            <h2 style={{ fontSize: "16px", fontWeight: 700, color: "#111827", marginBottom: "8px" }}>Move on to {sections[pendingTab].label}?</h2>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px", lineHeight: 1.6 }}>
              {isRoundsType(sections[currentTab].type)
                ? `${sections[currentTab].label} isn't marked complete yet.`
                : `You still have ${remainingInSection(sections[currentTab])} set${remainingInSection(sections[currentTab]) === 1 ? "" : "s"} to log in ${sections[currentTab].label}.`}
            </p>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setPendingTab(null)} style={{ flex: 1, padding: "12px", background: "transparent", border: "1px solid #d1d5db", borderRadius: "8px", color: "#6b7280", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>Keep going</button>
              <button onClick={() => { setActiveTab(pendingTab); setPendingTab(null); }} style={{ flex: 1, padding: "12px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}>Move on</button>
            </div>
          </div>
        </div>
      )}

      {/* Superset picker — pair with another exercise in the workout, or add one from the library */}
      {pickerFor !== null && session && (() => {
        // Candidates come from the CURRENT tab's section so a superset always
        // stays within one tab (prevents grouped exercises drifting to another
        // section and vanishing). Members already in the group are shown so the
        // athlete can keep adding more.
        const sectionExs = sections[currentTab]?.exercises ?? [];
        const gid = groupIdOf(pickerFor);
        const memberNames = (gid ? (supersetGroups[gid] || []) : [pickerFor])
          .map((id) => session.exercises.find((e) => e.id === id)?.name)
          .filter((n): n is string => !!n);
        const candidates = sectionExs.filter((e) => e.id !== pickerFor && !groupIdOf(e.id));
        const q = librarySearch.trim().toLowerCase();
        const libResults = (library ?? []).filter((l) => !q || l.name.toLowerCase().includes(q)).slice(0, 40);
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 50 }} onClick={() => setPickerFor(null)}>
            <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: "16px 16px 0 0", padding: "18px 18px 24px", maxWidth: "640px", width: "100%", maxHeight: "80vh", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px", gap: "8px" }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: "16px", fontWeight: 700, color: "#111827" }}>Build a superset</h2>
                  <p style={{ fontSize: "12px", color: "#6b7280", marginTop: "2px" }}>{memberNames.join(" + ")}{memberNames.length < 2 ? " · add one or more below" : " · add more, or tap Done"}</p>
                </div>
                <button onClick={() => setPickerFor(null)} style={{ background: "transparent", border: "none", fontSize: "20px", color: "#9ca3af", cursor: "pointer", lineHeight: 1, flexShrink: 0 }}>×</button>
              </div>
              <div style={{ display: "flex", gap: "6px", marginBottom: "12px" }}>
                {(["session", "library"] as const).map((m) => (
                  <button key={m} onClick={() => setPickerMode(m)} style={{ flex: 1, padding: "8px", borderRadius: "8px", border: "1px solid " + (pickerMode === m ? "#F28500" : "#e5e7eb"), background: pickerMode === m ? "rgba(242,133,0,0.06)" : "#fff", color: pickerMode === m ? "#F28500" : "#6b7280", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}>
                    {m === "session" ? "In this workout" : "From library"}
                  </button>
                ))}
              </div>
              {error && <div style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "8px 12px", color: "#dc2626", fontSize: "12px", marginBottom: "10px" }}>{error}</div>}
              <div style={{ overflowY: "auto", flex: 1 }}>
                {pickerMode === "session" ? (
                  candidates.length === 0 ? (
                    <p style={{ color: "#9ca3af", fontSize: "13px", padding: "8px 2px" }}>No other exercises in this section to pair with — try adding one from the library.</p>
                  ) : (
                    candidates.map((e) => (
                      <button key={e.id} onClick={() => makeSuperset(pickerFor, e.id)} style={pickRow}>
                        <span style={{ fontSize: "14px", color: "#111827" }}>{e.name}</span>
                        <span style={{ fontSize: "12px", color: "#F28500", fontWeight: 600 }}>Pair →</span>
                      </button>
                    ))
                  )
                ) : (
                  <>
                    <input value={librarySearch} onChange={(e) => setLibrarySearch(e.target.value)} placeholder="Search the library…" autoFocus
                      style={{ width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", boxSizing: "border-box", marginBottom: "8px", fontFamily: "inherit" }} />
                    {library === null ? (
                      <p style={{ color: "#9ca3af", fontSize: "13px", padding: "8px 2px" }}>Loading library…</p>
                    ) : (
                      libResults.map((l) => (
                        <button key={l.id} disabled={busyAdd} onClick={() => addLibraryPartner(pickerFor, l)} style={pickRow}>
                          <span style={{ fontSize: "14px", color: "#111827" }}>{l.name}<span style={{ color: "#9ca3af", fontSize: "12px" }}>{l.muscleGroup ? ` · ${l.muscleGroup}` : ""}</span></span>
                          <span style={{ fontSize: "12px", color: "#F28500", fontWeight: 600 }}>{busyAdd ? "…" : "Add →"}</span>
                        </button>
                      ))
                    )}
                  </>
                )}
              </div>
              <button onClick={() => setPickerFor(null)} style={{ marginTop: "12px", padding: "12px", borderRadius: "8px", border: "none", background: "#F28500", color: "#fff", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}>
                {memberNames.length >= 2 ? "Done" : "Close"}
              </button>
            </div>
          </div>
        );
      })()}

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

// Extract a YouTube video id from watch/youtu.be/embed/shorts URLs. Returns null
// for anything that can't be embedded as a player (e.g. a legacy search link).
function youTubeId(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") return u.searchParams.get("v");
      const m = u.pathname.match(/^\/(?:embed|shorts|v)\/([^/?#]+)/);
      if (m) return m[1];
    }
  } catch { /* not a URL */ }
  return null;
}

const stepBtn: React.CSSProperties = { background: "#fff", border: "1px solid #d1d5db", borderRadius: "6px", color: "#6b7280", width: "24px", height: "24px", fontSize: "14px", lineHeight: 1, cursor: "pointer", padding: 0 };
const restBtn: React.CSSProperties = { background: "transparent", border: "1px solid rgba(255,255,255,0.3)", borderRadius: "8px", color: "#fff", fontSize: "13px", fontWeight: 600, padding: "10px 14px", cursor: "pointer" };
const addBtn: React.CSSProperties = { background: "#fff", border: "1px solid #d1d5db", borderRadius: "8px", color: "#374151", fontSize: "12px", fontWeight: 600, padding: "8px 12px", cursor: "pointer" };
// Per-set remove (the ✕ at the end of a set row). Muted so it never competes
// with the tick; greyed out when only one set remains.
const setDelBtn = (disabled: boolean): React.CSSProperties => ({
  background: "transparent", border: "none", borderRadius: "6px", padding: 0,
  color: disabled ? "#e5e7eb" : "#c0736c", fontSize: "13px", lineHeight: 1,
  cursor: disabled ? "default" : "pointer",
});
const videoPill: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: "6px", background: "#F28500", color: "#fff", borderRadius: "999px", padding: "5px 12px", fontSize: "12px", fontWeight: 600, textDecoration: "none" };
const howtoPill: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: "6px", background: "transparent", border: "1px solid #d1d5db", borderRadius: "999px", padding: "5px 12px", fontSize: "12px", fontWeight: 600, color: "#4169E1", cursor: "pointer" };
const pickRow: React.CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "left", background: "#f8f9fa", border: "1px solid #eef0f2", borderRadius: "8px", padding: "12px 14px", marginBottom: "6px", cursor: "pointer" };
const removeBtn: React.CSSProperties = { background: "transparent", border: "1px solid rgba(220,38,38,0.3)", borderRadius: "6px", color: "#dc2626", fontSize: "11px", fontWeight: 600, padding: "3px 8px", cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap" };
function completeBtn(done: boolean): React.CSSProperties {
  return { flex: "1 1 auto", minWidth: "160px", padding: "10px", borderRadius: "8px", fontSize: "13px", fontWeight: 700, cursor: "pointer", border: "1px solid #16a34a", background: done ? "#16a34a" : "rgba(22,163,74,0.08)", color: done ? "#fff" : "#16a34a" };
}

export default function LogWorkoutPage() {
  return <Suspense><LogWorkoutInner /></Suspense>;
}
