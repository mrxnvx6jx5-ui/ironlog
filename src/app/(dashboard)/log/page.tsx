"use client";
import { useState, useEffect, useCallback, useMemo, useRef, Fragment, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { primeAudio, playRestStart, playRestEnd } from "@/lib/sound";
import { cappedWarmupSets, leadReps, warmupRamp } from "@/lib/workout/warmup";
import RoundTimer, { type TimerConfig } from "@/components/app/RoundTimer";
import SetTimer from "@/components/app/SetTimer";
import { formatDuration, isPerSide, isTimed, setStride, SIDE_LABELS } from "@/lib/workout/duration";
import { formatDistance, isDistance } from "@/lib/workout/distance";
import { roundCount, roundRows, setRows, timerTarget } from "@/lib/workout/set-rows";
import { blockProgress, shortDate, type BlockProgress } from "@/lib/programs/block-progress";
import AmrapTimer from "@/components/app/AmrapTimer";
import { estimateEnergyKJ, estimateDistanceKm } from "@/lib/energy";
import { useWakeLock } from "@/lib/useWakeLock";
import { Button, Card, Select, Switch, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow as meta, micro, sectionEyebrow as eyebrow } from "@/components/ds/text";
import Stat from "@/components/app/Stat";
import {
  DEFAULT_REST, equipmentSummary, focusSummary, formatTime,
  roleBadge, sectionsFromSession, youTubeId,
  type Exercise, type Section, type Session,
} from "@/lib/workout/session-view";
import {
  checkpointSignature, describeProgress, hasLoggedWork, PROGRESS_VERSION, restoreSnapshot,
  type ProgressSnapshot, type SavedProgress,
} from "@/lib/workout/progress";
import { useSessionProgress, type SnapshotPayload } from "@/lib/workout/useSessionProgress";
import {
  clearActiveSession, readActiveSession, resumeElapsedSeconds, writeActiveSession,
} from "@/lib/workout/active-session";
import { applySwaps, buildStandIn, findAlternatives, isSwapId, type LibraryItem } from "@/lib/workout/substitutions";
import { completesRestGroup, restSecondsFor, shouldStartRest, supersetPeers } from "@/lib/workout/supersets";
import { describeSets, workoutOverview } from "@/lib/workout/overview";
import { useStoredFlag } from "@/lib/useStoredFlag";
import { FEATURE_VIDEOS_ENABLED } from "@/lib/feature-flags";
import { useCompactLandscape } from "@/lib/useCompactLandscape";
import SetRow from "@/components/app/log/SetRow";
import RemoveSetRow from "@/components/app/log/RemoveSetRow";
import { cellInput } from "@/components/app/log/styles";
import { removeSetAt, restoreRemoved } from "@/lib/workout/set-edit";

// Component state — not part of the shared view model.
/**
 * `seconds` is only meaningful on a timed exercise (see lib/workout/duration):
 * it holds what was actually held, starting at the prescription and rewritten
 * by the clock. `distance` is the equivalent for a distance-based exercise
 * (see lib/workout/distance): what was actually covered, typed in rather than
 * clocked. Both leave `reps` at "1" — one effort per set.
 */
type SetEntry = { reps: string; load: string; done: boolean; warmup: boolean; seconds?: string; distance?: string; };
type LastSet = { setNumber: number; reps: number; load: number };
type Feedback = { energy: number; sleep: number; soreness: number; motivation: number; difficulty: number; notes: string; };
type Rest = { exId: string; remaining: number; total: number };
type LibraryPick = { id: string; name: string; category: string; muscleGroup: string; equipment: string | null };
/**
 * An extra the coach thinks fits today, from GET /api/sessions/[id]/suggestions.
 * Carries its own prescription — sets, reps and rest chosen against the
 * session's intensity — so an added exercise arrives at sensible volume for the
 * day rather than a flat 3×10.
 */
type ExtraPick = LibraryPick & {
  equipmentLabel: string;
  kind: "more-volume" | "fills-a-gap" | "finisher" | "mobility";
  reason: string;
  sets: number;
  reps: string;
  durationSeconds: number | null;
  restSeconds: number;
};
type Suggested = { outcome: { label: string }; suggestions: ExtraPick[] };

/**
 * Prefilled sets for one exercise: the warm-up ramp, then the working sets.
 *
 * Warm-ups are always program-based (history only records working sets).
 * Ramped rather than repeated: reps come down as load goes up, so the last
 * warm-up rehearses the working set instead of adding fatigue. Anchored to the
 * working weight actually being attempted — the last recorded load where there
 * is one, the program target otherwise — because a ramp to a number the athlete
 * isn't lifting is no use.
 *
 * Working sets prefill from the last recorded performance when we have it
 * (carrying forward any weight added last time), and from the program when we
 * don't. Module-level because a travel-mode substitution needs exactly the same
 * prefill as the initial load.
 */
function buildSetEntries(ex: Exercise, recorded?: LastSet[]): SetEntry[] {
  // A held movement has no ramp and nothing to type: every set starts at the
  // prescribed time and the clock writes back what was actually held. Warm-up
  // ramping is skipped because ramping a plank means nothing.
  if (isTimed(ex)) {
    const seconds = String(ex.durationSeconds);
    const entry = (): SetEntry => ({
      reps: "1",
      load: ex.loadTarget?.toString() || "",
      done: false,
      warmup: false,
      seconds,
    });
    // "30s each side" is two efforts, not one. Two entries per set — left
    // first, by position — is what stops the second side being logged from
    // memory, or quietly skipped. The prescription is copied to each side
    // WHOLE: a per-side 3 x 30s is six thirty-second efforts, not six of
    // fifteen.
    const perSet = isPerSide(ex) ? 2 : 1;
    return Array.from({ length: ex.sets * perSet }, entry);
  }
  // A distance-based movement has no ramp either, and nothing a clock can
  // write back on its own — the athlete types what was actually covered,
  // starting from the prescription. Same per-side doubling as timed work: a
  // suitcase carry prescribed "20m each side" is two twenty-metre efforts.
  if (isDistance(ex)) {
    const distance = String(ex.distanceMeters);
    const entry = (): SetEntry => ({
      reps: "1",
      load: ex.loadTarget?.toString() || "",
      done: false,
      warmup: false,
      distance,
    });
    const perSet = isPerSide(ex) ? 2 : 1;
    return Array.from({ length: ex.sets * perSet }, entry);
  }
  const progReps = ex.reps.split("-")[0];
  const progLoad = ex.loadTarget?.toString() || "";
  const recordedTop = recorded?.[0]?.load ?? null;
  const rampTo = recordedTop && recordedTop > 0 ? recordedTop : ex.loadTarget ?? null;
  const warm: SetEntry[] = warmupRamp(
    leadReps(ex.reps) ?? 5,
    rampTo,
    cappedWarmupSets(ex.warmupSets, ex.sets),
  ).map((w) => ({
    reps: String(w.reps),
    load: w.load !== null ? String(w.load) : "",
    done: false,
    warmup: true,
  }));
  const main: SetEntry[] = Array.from({ length: ex.sets }, (_, i) => {
    if (recorded && recorded.length) {
      const r = recorded[Math.min(i, recorded.length - 1)];
      return { reps: String(r.reps), load: r.load ? String(r.load) : "", done: false, warmup: false };
    }
    return { reps: progReps, load: progLoad, done: false, warmup: false };
  });
  return [...warm, ...main];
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
  // Phone held sideways: the timers and the rest bar get a flatter, shorter
  // treatment so the clock stays on screen next to the set you're logging.
  const compact = useCompactLandscape();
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

  // A useCallback rather than a plain function because the device mirror below
  // depends on it: recreated every render it would restart that effect on every
  // tick of the clock it is there to record.
  const liveDurationSeconds = useCallback(() => {
    if (startedAt == null) return 0;
    const pausedNow = pauseStartRef.current ? Date.now() - pauseStartRef.current : 0;
    return Math.max(0, Math.floor((Date.now() - startedAt - pausedMsRef.current - pausedNow) / 1000));
  }, [startedAt]);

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

  // Exercise videos are off by default: on a phone the embed is the tallest
  // thing on the card, and most of the time you already know the movement.
  // Remembered per device — a preference about this screen, not this athlete.
  const [showVideos, setShowVideos] = useStoredFlag("ironlog:show-videos", false);

  // The "what's left" overlay, and the scroll position to put the athlete back
  // at when they close it.
  const [showOverview, setShowOverview] = useState(false);
  const overviewReturnY = useRef(0);
  // Which question the overlay is answering: what's left of today, or what's
  // left of the block. Both are read-only views over data already loaded.
  const [overviewTab, setOverviewTab] = useState<"workout" | "block">("workout");
  const [block, setBlock] = useState<BlockProgress | null>(null);
  const [blockLoaded, setBlockLoaded] = useState(false);
  // Exercise ids whose embedded video has been clicked to play (facade → iframe).
  const [videoPlaying, setVideoPlaying] = useState<Set<string>>(new Set());

  // A checkpoint found in the database for this session — an earlier attempt
  // that was interrupted. Offered on the start splash rather than applied
  // silently: restoring sets the athlete didn't expect would be worse than
  // asking. Cleared once resumed or discarded.
  const [savedProgress, setSavedProgress] = useState<SavedProgress | null>(null);

  /**
   * A snapshot waiting to be poured back into the page.
   *
   * Both ways back into a session go through here — the mirror this device kept
   * of a session that was interrupted, and a checkpoint the athlete accepted
   * from the prompt — so restoring is written once and behaves identically
   * however the athlete got there.
   */
  const [pendingRestore, setPendingRestore] = useState<
    { state: ProgressSnapshot; elapsed: number; paused: boolean; tab: number } | null
  >(null);
  // Set when a session was picked back up without being asked, so the page can
  // say so. An unexplained running clock is worse than no clock at all.
  const [resumed, setResumed] = useState(false);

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
  // Exercise picker. Opened two ways: to build a superset around an exercise
  // ("superset", anchored on it), or to add more work to the session because
  // there's time or energy left over ("extra", anchored on nothing).
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerIntent, setPickerIntent] = useState<"superset" | "extra">("superset");
  const [pickerFor, setPickerFor] = useState<string | null>(null); // exId we're pairing with
  const [pickerMode, setPickerMode] = useState<"suggested" | "session" | "library">("suggested");
  const [library, setLibrary] = useState<LibraryPick[] | null>(null);
  const [librarySearch, setLibrarySearch] = useState("");
  // Extras ranked against what this session is for. Refetched after every add,
  // because adding one changes what the session still needs.
  const [suggested, setSuggested] = useState<Suggested | null>(null);
  const [suggestFailed, setSuggestFailed] = useState(false);
  const [busyAdd, setBusyAdd] = useState(false);
  // Exercises pulled in from the library this session — the only ones that show
  // a remove control (program exercises can't be deleted mid-workout).
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  // docs/ui-refactor.md, problem #3: removing a set used to be a single tap
  // right next to the tick, with no way back. "Edit sets" is now a deliberate
  // toggle per card/superset block (keyed by its data-workout-block anchor id)
  // before a remove control appears at all, and removing one is undoable.
  const [editingSets, setEditingSets] = useState<Set<string>>(new Set());
  function toggleEditSets(blockKey: string) {
    setEditingSets(prev => {
      const next = new Set(prev);
      if (next.has(blockKey)) next.delete(blockKey); else next.add(blockKey);
      return next;
    });
  }
  // The most recently removed set, offered back for at least 5 seconds (the
  // plan's floor) before it's gone for good. One slot, not a stack — removing
  // a second set while the first's Undo is still showing simply replaces it,
  // same as any other toast.
  const [removedSet, setRemovedSet] = useState<{ exId: string; label: string; startIndex: number; entries: SetEntry[] } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (undoTimerRef.current) clearTimeout(undoTimerRef.current); }, []);
  function undoRemove() {
    if (!removedSet) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    const { exId, startIndex, entries } = removedSet;
    setSets(prev => ({ ...prev, [exId]: restoreRemoved(prev[exId] || [], { startIndex, entries }) }));
    setRemovedSet(null);
  }

  // Travel mode: training away from your own gym, without the programmed kit.
  // Off, the plan shows exactly what is programmed. On, each exercise offers
  // library stand-ins that avoid the equipment you haven't got. A substitution
  // applies to today's session only — it never edits the program.
  const [travelMode, setTravelMode] = useState(false);
  // Programmed exercise id -> the stand-in taking its place today. Client-side
  // only until the workout is logged; see substitute().
  const [swaps, setSwaps] = useState<Record<string, Exercise>>({});

  useEffect(() => {
    if (!sessionId) { router.push("/today"); return; }
    // Fetch the session template and the user's last recorded sets together, so
    // prefill can prefer last performance over the program target.
    Promise.all([
      fetch("/api/sessions/" + sessionId).then(res => (res.ok ? res.json() : null)),
      fetch(`/api/sessions/${sessionId}/last-sets`)
        .then(res => (res.ok ? res.json() : { lastByExercise: {} }))
        .catch(() => ({ lastByExercise: {} })),
      // An interrupted attempt at this session, if there is one.
      fetch(`/api/sessions/${sessionId}/progress`)
        .then(res => (res.ok ? res.json() : { progress: null }))
        .catch(() => ({ progress: null })),
    ]).then(([data, last, draft]) => {
      if (!data) { router.push("/today"); return; }
      setSession(data);
      const lastByExercise: Record<string, LastSet[]> = last?.lastByExercise ?? {};
      const init: Record<string, SetEntry[]> = {};
      const restInit: Record<string, number> = {};
      const roundExInit: Record<string, { reps: string; load: string }> = {};
      data.exercises.forEach((ex: Exercise) => {
        init[ex.id] = buildSetEntries(ex, lastByExercise[ex.id]);
        restInit[ex.id] = ex.restSeconds ?? DEFAULT_REST;
        roundExInit[ex.id] = { reps: ex.reps.split("-")[0], load: ex.loadTarget?.toString() || "" };
      });
      setSets(init);
      setRestByExercise(restInit);
      setRoundEx(roundExInit);

      // A session this device was in the middle of — a reload, a crash, a tab
      // the phone dropped. Picked straight back up rather than offered: the
      // athlete never stopped training, so there is no decision to interrupt
      // them for, and the whole point is that a refresh costs them nothing.
      const live = readActiveSession(sessionId);
      if (live) {
        setPendingRestore({
          state: live.state,
          elapsed: resumeElapsedSeconds(live),
          paused: live.paused,
          tab: live.activeTab,
        });
        setResumed(true);
        setLoading(false);
        return;
      }

      // Nothing live here, so fall back to the server draft — a session
      // interrupted on another device, or on another day. That one is offered
      // rather than applied: restoring sets the athlete isn't expecting, hours
      // or a phone later, would be worse than asking. Only offer a resume that
      // would actually restore something.
      const saved = draft?.progress as SavedProgress | null | undefined;
      if (saved && hasLoggedWork(saved.state)) setSavedProgress(saved);
      setLoading(false);
    });
  }, [sessionId, router]);

  /**
   * Pour a snapshot back into the page and put the session back on the clock.
   *
   * Merged onto the freshly prefilled session rather than replacing it, so an
   * exercise added to the template since the checkpoint keeps its prefill
   * instead of disappearing. There is no start countdown on this path — the
   * athlete is already warm — and the clock is wound back so the session
   * duration stays honest across the interruption.
   *
   * `sets` is a dependency because the prefill is what the snapshot is merged
   * onto; the guard is `pendingRestore`, which is cleared here, so this runs
   * once per resume and not on every keystroke afterwards.
   */
  useEffect(() => {
    if (!pendingRestore) return;
    setPendingRestore(null);
    const restored = restoreSnapshot(pendingRestore.state, sets);
    // A snapshot we no longer understand restores nothing and leaves the
    // athlete on the start splash, rather than half a session.
    if (!restored.restored) return;
    setSets(restored.sets);
    setRoundsBySection(restored.roundsBySection);
    setRoundEx((prev) => ({ ...prev, ...restored.roundEx }));
    setSectionDone(restored.sectionDone);
    setSupersetGroups(restored.supersetGroups);
    // Bring back any travel-mode stand-ins, and the mode itself, so a resumed
    // session looks like the one that was interrupted. The library isn't
    // fetched here: it feeds the stand-in dropdowns on the start splash, which
    // a session already underway is past.
    setSwaps(restored.swaps);
    if (Object.keys(restored.swaps).length > 0) setTravelMode(true);
    setAddedIds(new Set(pendingRestore.state.addedIds ?? []));
    // Restored group ids are "g0", "g1"…; keep the counter clear of them so a
    // superset made after resuming doesn't collide with a restored one.
    for (const gid of Object.keys(restored.supersetGroups)) {
      const n = Number(gid.replace(/^g/, ""));
      if (Number.isFinite(n)) groupSeq.current = Math.max(groupSeq.current, n + 1);
    }
    // The clock. A session interrupted while paused comes back paused, at the
    // reading it stopped at.
    pausedMsRef.current = 0;
    pauseStartRef.current = pendingRestore.paused ? Date.now() : null;
    setPaused(pendingRestore.paused);
    setStartedAt(Date.now() - pendingRestore.elapsed * 1000);
    setElapsed(pendingRestore.elapsed);
    setActiveTab(pendingRestore.tab);
    setStarted(true);
  }, [pendingRestore, sets]);

  // The "picked up where you left off" line explains a state the athlete didn't
  // ask for. Once it has been read it is just clutter, so it goes on its own.
  useEffect(() => {
    if (!resumed) return;
    const id = setTimeout(() => setResumed(false), 10_000);
    return () => clearTimeout(id);
  }, [resumed]);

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

  /**
   * Guard against abandoning an in-progress session.
   *
   * In-app navigation (the Back button) and the browser back gesture surface
   * the "complete this session?" splash — leaving the page is a decision about
   * the session, and the athlete should get to make it deliberately.
   *
   * A reload is not that. It used to raise the browser's native "changes you
   * made may not be saved" warning, which was both an obstacle and, since the
   * session is mirrored to this device after every render, untrue: the page
   * comes back mid-session with the clock running and every set intact. So the
   * `beforeunload` handler is gone and a refresh is simply free.
   */
  useEffect(() => {
    if (!inProgress) return;
    // Push a sentinel entry so the first Back pops back onto this page; we then
    // re-push it and show the splash instead of actually leaving.
    window.history.pushState(null, "", window.location.href);
    const onPopState = () => {
      window.history.pushState(null, "", window.location.href);
      setPendingLeave("/today");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [inProgress]);

  // Navigate away, unless a session is underway — then prompt to complete first.
  function guardedLeave(dest: string) {
    if (inProgress) { setPendingLeave(dest); return; }
    router.push(dest);
  }
  // Step away without logging the workout as history. The checkpoint is
  // refreshed on the way out and deliberately left in place, so the session is
  // offered back for resuming rather than lost — this used to discard
  // everything the athlete had done.
  function leaveWithoutSaving() {
    const dest = pendingLeave ?? "/today";
    setPendingLeave(null);
    void saveProgressNow();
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

  function updateSet(exId: string, i: number, field: "reps" | "load" | "distance", val: string) {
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

  /**
   * Open and close the "what's left" overlay.
   *
   * The point of it is to answer a question without costing the athlete their
   * place, so the scroll position is captured on the way in and restored on the
   * way out. The overlay scrolls itself and contains its overscroll, so a flick
   * through the remaining work never scrolls the workout underneath.
   */
  function openOverview() {
    overviewReturnY.current = typeof window === "undefined" ? 0 : window.scrollY;
    setShowOverview(true);
  }

  /**
   * The block's remaining work, fetched the first time it's asked for.
   *
   * Lazy because most times the overlay is opened it's to check today's sets,
   * and the schedule is a second request the athlete shouldn't pay for unless
   * they want it. Read-only: nothing about looking at the block touches the
   * workout in progress or anything already logged.
   */
  async function loadBlock() {
    if (blockLoaded || !sessionId) return;
    setBlockLoaded(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await fetch(`/api/schedule?tz=${encodeURIComponent(tz)}`);
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      // Today in the athlete's own zone — a UTC "today" puts an evening
      // session in UTC+10 on the wrong side of the line.
      const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: tz });
      setBlock(blockProgress(data.scheduled ?? [], todayKey, { sessionId }));
    } catch { /* the workout view is unaffected; the tab just stays empty */ }
  }

  function showBlockTab() {
    setOverviewTab("block");
    void loadBlock();
  }
  function closeOverview() {
    setShowOverview(false);
    if (typeof window === "undefined") return;
    // After paint, so the workout is laid out again before we scroll it.
    const y = overviewReturnY.current;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }

  /**
   * Begin the rest countdown for the work just finished, with the bell.
   *
   * For a superset that's the whole block, and the block rests for the longest
   * of its parts — a pair of a 90s lift and a 60s accessory needs 90, and
   * taking whichever movement happened to be ticked last would make the rest
   * depend on the order the athlete worked through the round.
   */
  function startRest(exIds: string[]) {
    if (exIds.length === 0) return;
    primeAudio();
    const total = restSecondsFor(exIds, restByExercise, DEFAULT_REST);
    if (total > 0) {
      playRestStart();
      setRest({ exId: exIds[0], remaining: total, total });
    }
  }

  /** The exercises that rest together with this one — itself, if it's alone. */
  const restGroupFor = (exId: string) => restPeers[exId] ?? [exId];

  /**
   * Tick a set done (or undo it).
   *
   * The rest decision is made on the sets as they will be, not as they were —
   * and for a superset it waits for the whole round. Ticking the first movement
   * of a pair used to start the countdown while the athlete was still walking
   * to the second, so the bell rang mid-round and the timer was worth ignoring.
   */
  function toggleSet(exId: string, i: number) {
    const current = sets[exId] ?? [];
    if (!current[i]) return;
    const nextDone = !current[i].done;
    const next = { ...sets, [exId]: current.map((s, j) => (j === i ? { ...s, done: nextDone } : s)) };
    setSets(next);
    if (nextDone && shouldStartRest(exId, i, next, restPeers, strideById)) startRest(restGroupFor(exId));
  }

  /**
   * The clock finished, or was stopped early, on a timed set.
   *
   * Records what was actually held and ticks the set done either way — the
   * athlete stopped because the set was over, and making them tick it as well
   * is a second action for a decision they've already made. Rest starts on the
   * same rules as any other completed set.
   */
  function recordHeld(exId: string, i: number, held: number, completed: boolean) {
    const current = sets[exId] ?? [];
    if (!current[i]) return;
    // Stopping at zero (a mis-tap straight after starting) records nothing and
    // leaves the set open, rather than logging a 0-second hold.
    if (!completed && held <= 0) return;
    const next = {
      ...sets,
      [exId]: current.map((s, j) => (j === i ? { ...s, seconds: String(held), done: true } : s)),
    };
    setSets(next);
    if (shouldStartRest(exId, i, next, restPeers, strideById)) startRest(restGroupFor(exId));
  }

  /** Retarget every set of a timed exercise that hasn't been done yet. */
  function setExerciseDuration(exId: string, seconds: number) {
    const target = Math.max(5, Math.min(3600, seconds));
    setSets(prev => ({
      ...prev,
      [exId]: (prev[exId] ?? []).map(s => (s.done ? s : { ...s, seconds: String(target) })),
    }));
  }

  /** Retarget every set of a distance-based exercise that hasn't been done yet. */
  function setExerciseDistance(exId: string, meters: number) {
    const target = Math.max(1, Math.min(100_000, meters));
    setSets(prev => ({
      ...prev,
      [exId]: (prev[exId] ?? []).map(s => (s.done ? s : { ...s, distance: String(target) })),
    }));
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
        // `seconds`/`distance` carry too: adding a set to a timed or
        // distance-based movement should offer the same clock or metres box
        // the rest of them are running, not fall back to 30s / 20m.
        const seed: SetEntry = {
          reps: lastWork?.reps ?? "", load: lastWork?.load ?? "", done: false, warmup: false,
          ...(lastWork?.seconds ? { seconds: lastWork.seconds } : {}),
          ...(lastWork?.distance ? { distance: lastWork.distance } : {}),
        };
        // A per-side round is a pair — adding one side alone would strand it,
        // and every position after it would then read as the wrong side.
        next[exId] = [...arr, ...Array.from({ length: strideOf(exId) }, () => ({ ...seed }))];
      }
      return next;
    });
  }

  // Remove one set (both sides of a per-side round together) from an
  // exercise. Keeps at least one set so an exercise is never left empty (use
  // the exercise-level "Remove" for library-added ones). `label` is what the
  // Undo message names — the caller already knows whether this reads as "set
  // 3" or "round 2 of Bench press".
  function removeSet(exId: string, i: number, label: string) {
    const arr = sets[exId] || [];
    const result = removeSetAt(arr, i, strideOf(exId));
    if (!result) return;
    setSets(prev => ({ ...prev, [exId]: result.sets }));
    setRemovedSet({ exId, label, startIndex: result.removed.startIndex, entries: result.removed.entries });
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    // "At least 5 seconds" per the plan — 6s leaves a margin.
    undoTimerRef.current = setTimeout(() => setRemovedSet(null), 6000);
  }

  // Whole-exercise logging: set every working set of the given exercises done
  // (or not), starting a rest when marking complete.
  function completeExercises(exIds: string[], done: boolean) {
    setSets(prev => {
      const next = { ...prev };
      for (const id of exIds) next[id] = (prev[id] || []).map(s => (s.warmup ? s : { ...s, done }));
      return next;
    });
    // Same rule as a single tick: finishing one movement of a superset isn't
    // the end of the round, so it isn't the start of the rest.
    if (done && completesRestGroup(exIds, restPeers)) startRest(restGroupFor(exIds[0]));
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

  /** Load the catalogue once; both the superset picker and travel mode need it. */
  async function ensureLibrary(): Promise<LibraryPick[]> {
    if (library) return library;
    const res = await fetch("/api/library");
    if (!res.ok) return [];
    const d = await res.json().catch(() => ({}));
    const list: LibraryPick[] = d.exercises ?? [];
    setLibrary(list);
    return list;
  }

  /**
   * Extras that fit today, ranked server-side against what the session is for.
   *
   * A failure here is not an error the athlete needs to see — the library tab
   * is right there and does the same job — so it just hides the tab.
   */
  async function loadSuggestions() {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/sessions/${sessionId}/suggestions`);
      if (!res.ok) { setSuggestFailed(true); return; }
      setSuggested(await res.json());
      setSuggestFailed(false);
    } catch { setSuggestFailed(true); }
  }

  /**
   * Build a superset around an exercise: pair it with another, or pull one in.
   *
   * Opens on what's already in the workout, which is what this button has
   * always been for and costs nothing to pair. Suggestions sit one tab away.
   */
  async function openPicker(exId: string) {
    setPickerOpen(true);
    setPickerIntent("superset");
    setPickerFor(exId);
    setPickerMode("session");
    setLibrarySearch("");
    void loadSuggestions();
    await ensureLibrary();
  }

  /**
   * Add more work to the session — the "I've got another twenty minutes" path.
   *
   * Unanchored: the exercise lands at the end of the current section on its own
   * rather than being supersetted with anything, because extending a session is
   * not the same as pairing two movements.
   */
  async function openExtras() {
    setPickerOpen(true);
    setPickerIntent("extra");
    setPickerFor(null);
    setPickerMode("suggested");
    setLibrarySearch("");
    void loadSuggestions();
    await ensureLibrary();
  }

  function closePicker() {
    setPickerOpen(false);
    setPickerFor(null);
  }

  /**
   * Pull a new exercise from the library into the session. Note: this creates a
   * real Exercise row (needed to log it), flagged ephemeral by the API so it
   * logs today without joining the program.
   *
   * `pairWith` supersets it with an existing exercise; without it the exercise
   * stands alone at the end of its section. A suggestion brings its own
   * prescription; a plain library pick falls back to three sets of ten.
   */
  async function addFromLibrary(
    pick: LibraryPick | ExtraPick,
    { pairWith, sectionId }: { pairWith: string | null; sectionId: string | null },
  ) {
    if (!session) return;
    setBusyAdd(true); setError(null);
    const prescribed = "reason" in pick ? pick : null;
    const res = await fetch(`/api/sessions/${session.id}/exercises`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        libraryExerciseId: pick.id,
        sectionId,
        reps: prescribed?.reps ?? "10",
        durationSeconds: prescribed?.durationSeconds ?? null,
        sets: prescribed?.sets ?? 3,
        restSeconds: prescribed?.restSeconds ?? null,
      }),
    });
    setBusyAdd(false);
    if (!res.ok) { const d = await res.json().catch(() => ({})); setError(d.error || "Could not add exercise."); return; }
    const created: Exercise = await res.json();
    setSession(prev => (prev ? { ...prev, exercises: [...prev.exercises, created] } : prev));
    // buildSetEntries rather than a bespoke entry here: it's the one place that
    // already knows how to prefill a timed or distance-based exercise (seconds
    // / distance carried onto every entry, not just left to a renderer's
    // fallback) as well as a plain rep-counted one.
    setSets(prev => ({ ...prev, [created.id]: buildSetEntries(created) }));
    setRestByExercise(prev => ({ ...prev, [created.id]: created.restSeconds ?? DEFAULT_REST }));
    setAddedIds(prev => { const n = new Set(prev); n.add(created.id); return n; });
    if (pairWith) makeSuperset(pairWith, created.id);
    // The session has changed, so what it still needs has too.
    void loadSuggestions();
  }

  /** Where an added exercise belongs: with the exercise it pairs with, or at
   *  the end of the section being trained. */
  function addTarget(): { pairWith: string | null; sectionId: string | null } {
    if (pickerIntent === "superset" && pickerFor) {
      return { pairWith: pickerFor, sectionId: session?.exercises.find(e => e.id === pickerFor)?.sectionId ?? null };
    }
    const sectionExs = sections[currentTab]?.exercises ?? [];
    return { pairWith: null, sectionId: sectionExs[0]?.sectionId ?? null };
  }

  /**
   * Turn travel mode on or off.
   *
   * Switching it off puts the programmed session back exactly as it was: every
   * stand-in is dropped, so "not in travel mode" always means "what the program
   * says", with nothing left behind from a session you decided against.
   */
  async function toggleTravelMode(next: boolean) {
    setTravelMode(next);
    setError(null);
    if (next) { await ensureLibrary(); return; }
    setSwaps({});
  }

  /**
   * Stand a library exercise in for a programmed one, for today only. An empty
   * `libraryExerciseId` puts the programmed exercise back.
   *
   * Nothing is written to the session here. The obvious implementation — create
   * the substitute as a real Exercise row the moment it's picked — leaves a
   * mess behind the first time someone swaps and then closes the tab: the row
   * survives, the client's memory of *what it replaced* does not, and the next
   * visit shows the barbell squat and its stand-in side by side. So the swap
   * stays in the client, and rows are created at the end for the stand-ins that
   * were actually trained (see materialiseSwaps).
   */
  function substitute(programmedId: string, libraryExerciseId: string) {
    if (!session) return;
    const programmed = session.exercises.find((e) => e.id === programmedId);
    if (!programmed) return;
    setError(null);

    if (!libraryExerciseId) {
      setSwaps((prev) => { const n = { ...prev }; delete n[programmedId]; return n; });
      return;
    }
    const replacement = (library ?? []).find((l) => l.id === libraryExerciseId);
    if (!replacement) return;

    const standIn = buildStandIn(programmed, replacement);
    setSwaps((prev) => ({ ...prev, [programmedId]: standIn }));
    // Prefill it like any other exercise. No history to draw on — it's a
    // different movement — so this is the program's reps with a blank load.
    setSets((prev) => ({ ...prev, [standIn.id]: buildSetEntries(standIn) }));
    setRestByExercise((prev) => ({ ...prev, [standIn.id]: standIn.restSeconds ?? DEFAULT_REST }));
    setRoundEx((prev) => ({ ...prev, [standIn.id]: { reps: standIn.reps.split("-")[0], load: "" } }));
  }

  /**
   * Turn the stand-ins that were actually trained into real Exercise rows, and
   * return the id each temporary stand-in id maps to.
   *
   * Sets are logged against an exercise id, so a stand-in needs a row before
   * its work can be recorded — logging a dumbbell squat against the barbell
   * squat's id would put a lift into history that never happened. The rows are
   * `ephemeral`: they count today and never join the program, the same
   * mechanism a mid-workout superset partner already uses.
   *
   * Only stand-ins with logged sets get a row. Swapping an exercise and then
   * not doing it should leave no trace.
   */
  async function materialiseSwaps(
    trainedStandInIds: Set<string>,
  ): Promise<{ ok: true; ids: Record<string, string> } | { ok: false; message: string }> {
    if (!session) return { ok: true, ids: {} };
    const ids: Record<string, string> = {};
    for (const [programmedId, standIn] of Object.entries(swaps)) {
      if (!trainedStandInIds.has(standIn.id)) continue;
      const programmed = session.exercises.find((e) => e.id === programmedId);
      const res = await fetch(`/api/sessions/${session.id}/exercises`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          libraryExerciseId: standIn.libraryExerciseId,
          sectionId: programmed?.sectionId ?? null,
          reps: standIn.reps,
          sets: standIn.sets,
          warmupSets: standIn.warmupSets ?? 0,
          restSeconds: standIn.restSeconds,
          role: standIn.role ?? "accessory",
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        return { ok: false, message: d.error || `Could not record ${standIn.name}.` };
      }
      const created: Exercise = await res.json();
      ids[standIn.id] = created.id;
    }
    return { ok: true, ids };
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

  /**
   * The session as it will be trained: stand-ins sitting in the slots of the
   * exercises they replace. The plan, the exercise cards, what counts as
   * remaining and what gets logged all go through this, so a swap is honoured
   * everywhere or nowhere.
   *
   * Deliberately a function rather than a value computed once per render: as a
   * shared render const it pulls the finish path — which reads the session
   * clock — into the compiler's render-phase analysis, and reading a clock
   * during render isn't allowed.
   */
  function trainedSession(from: Session): Session {
    return { ...from, exercises: applySwaps(from.exercises, swaps) };
  }

  // Working (non-warm-up) sets not yet ticked done. Rounds sections are "done"
  // when their timer finished or the user marked them complete.
  function remainingInSection(sec: Section): number {
    if (isRoundsType(sec.type)) return sectionDone[sec.key] ? 0 : 1;
    return sec.exercises.reduce((a, ex) => a + (sets[ex.id] || []).filter((s) => !s.warmup && !s.done).length, 0);
  }
  function remainingSets(): number {
    if (!session) return 0;
    return sectionsFromSession(trainedSession(session)).reduce((a, sec) => a + remainingInSection(sec), 0);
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
    // exercises; other sections use the ticked working sets. Built from the
    // swapped view, so a travel-mode stand-in is what lands in history — never
    // the programmed exercise the athlete didn't actually do.
    const allSets: { exerciseId: string; setNumber: number; reps: number; durationSeconds?: number | null; distanceMeters?: number | null; side?: "L" | "R" | null; load: number; warmup?: boolean }[] = [];
    const trained = trainedSession(session);
    for (const sec of sectionsFromSession(trained)) {
      if (isRoundsType(sec.type)) {
        const r = sec.type === "interval" ? (sec.rounds ?? 0) : (roundsBySection[sec.key] ?? 0);
        for (const ex of sec.exercises) {
          const inp = roundEx[ex.id] ?? { reps: ex.reps, load: ex.loadTarget?.toString() ?? "" };
          for (let i = 1; i <= r; i++) allSets.push({ exerciseId: ex.id, setNumber: i, reps: parseInt(inp.reps) || 0, load: parseFloat(inp.load) || 0 });
        }
      } else {
        for (const ex of sec.exercises) {
          // Warm-ups are recorded too now, flagged and numbered in their own
          // sequence so a working set is still "set 1". Everything that measures
          // training — volume, PBs, adherence, prefill — filters them out; the
          // session summary is what they are recorded for.
          let workIdx = 0;
          let warmIdx = 0;
          // Rows carry the side, so an unfinished round still records the side
          // it was: taking side from the surviving sets' own order would relabel
          // a lone right-side effort as a left one.
          // setStride(ex) rather than the render-scope stride map: submit is
          // not render, and the exercise is right here to ask.
          setRows(sets[ex.id] || [], setStride(ex))
            .filter(({ entry }) => entry.done)
            .forEach(({ entry: s, side }) =>
              allSets.push({
                exerciseId: ex.id,
                setNumber: s.warmup ? ++warmIdx : ++workIdx,
                reps: parseInt(s.reps) || 0,
                // A timed set logs the seconds actually held alongside its
                // single rep, so history knows it was a 42-second hold and not
                // forty-two of something. A distance-based set does the same
                // with metres covered.
                durationSeconds: isTimed(ex) ? Number(s.seconds) || null : null,
                distanceMeters: isDistance(ex) ? Number(s.distance) || null : null,
                // Which side this effort was. The work is recorded WHOLE on
                // each side — a per-side 30s hold is two 30-second records,
                // not one split in half.
                side,
                load: parseFloat(s.load) || 0,
                warmup: s.warmup,
              }));
        }
      }
    }
    // Travel-mode stand-ins exist only in the client until here. Give the ones
    // that were actually trained a real (ephemeral) row, then point their sets
    // at it — so history records the movement performed, not the one programmed.
    const trainedStandIns = new Set(allSets.map((s) => s.exerciseId).filter(isSwapId));
    const created = await materialiseSwaps(trainedStandIns);
    if (!created.ok) { setError(created.message); setSaving(false); return; }
    for (const set of allSets) {
      if (isSwapId(set.exerciseId)) set.exerciseId = created.ids[set.exerciseId] ?? set.exerciseId;
    }

    const durationSeconds = liveDurationSeconds();
    const volume = allSets.filter((s) => !s.warmup).reduce((a, s) => a + s.reps * s.load, 0);
    const res = await fetch("/api/sessions/log", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.id, sets: allSets, durationSeconds }),
    });
    if (res.ok) {
      const log = await res.json();
      setRest(null);
      // Cardio-dominant session → estimate distance and use a higher MET.
      const cardioNames = trained.exercises.filter((e) => e.library?.category === "cardio").map((e) => e.name);
      const isCardio = cardioNames.length > 0 && cardioNames.length >= trained.exercises.length / 2;
      const energyKJ = estimateEnergyKJ({ sex: profile?.sex, bodyweightKg: profile?.bodyweightKg, durationSeconds, met: isCardio ? 8 : 5 });
      const distanceKm = isCardio ? estimateDistanceKm(cardioNames, durationSeconds) : 0;
      setSummary({ volume: Math.round(volume), sets: allSets.length, duration: durationSeconds, energyKJ, distanceKm });
      setWorkoutLogId(log.id);
      setShowFeedback(true); // stops the session timer (effect depends on showFeedback)
      // The workout is real history now; both resume copies have done their job.
      clearActiveSession(session.id);
      void clearProgress();
      setSaving(false);
    } else {
      try { const d = await res.json(); setError(d.error || "Failed to save"); } catch { setError("Failed to save"); }
      // The submit failed, which is exactly when the checkpoint has to be
      // current — the athlete may well close the tab on the error.
      void saveProgressNow();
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
    // Exercise-overhaul Step 2 (docs/exercise-overhaul.md): a rewritten set of
    // cues + one common mistake, when scripts/rewrite-descriptions.ts has run
    // for this exercise. Falls back to the raw GitHub instructions below when
    // there's no row yet — never shows nothing just because the rewrite hasn't
    // reached this exercise.
    const cues = ex.library?.content?.cues ?? null;
    const commonMistake = ex.library?.content?.commonMistake ?? null;
    // Exercise overhaul Step 5 Option B (docs/exercise-overhaul.md): the
    // video audit found nearly half of existing videos look wrong post-
    // rename, so the whole video UI is behind FEATURE_VIDEOS_ENABLED
    // (currently off) — nulling it out here, at the one place `video` is
    // read, is what makes every conditional below (the player, the toggle,
    // the external-link fallback) fall away together without a flag check
    // at each one.
    const video = FEATURE_VIDEOS_ENABLED ? ex.library?.videoUrl : null;
    const ytId = youTubeId(video);
    const playing = videoPlaying.has(ex.id);
    if (!instr && !cues && !video) {
      return <p style={{ ...meta, margin: "0 2px 10px" }}>NO INSTRUCTIONS RECORDED FOR THIS EXERCISE.</p>;
    }
    const hasHowTo = !!cues || !!instr;
    return (
      <div style={{ marginBottom: "var(--gap-inline)" }}>
        {video && ytId && showVideos && (
          <div style={{ position: "relative", width: "100%", paddingBottom: "56.25%", height: 0, borderRadius: "var(--radius-sm)", overflow: "hidden", marginBottom: "var(--space-2)", background: "var(--bark-950)" }}>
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
                type="button"
                onClick={() => setVideoPlaying(prev => new Set(prev).add(ex.id))}
                title={`Play ${ex.name} video`}
                aria-label={`Play ${ex.name} video`}
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, cursor: "pointer", padding: 0, backgroundImage: `url(https://img.youtube.com/vi/${ytId}/hqdefault.jpg)`, backgroundSize: "cover", backgroundPosition: "center", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {/* A mono capsule on a solid ground rather than a glyph — this
                    brand has no icon set, and labels sit on solid capsules. */}
                <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: "var(--radius-full)", background: "var(--ochre)", color: "var(--bark-950)", fontFamily: "var(--font-mono)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)", padding: "10px 20px", boxShadow: "var(--shadow-md)" }}>PLAY</span>
              </button>
            )}
          </div>
        )}
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
          {/* Videos are off by default to keep the card short on a phone. The
              control sits in the row that already exists rather than adding one,
              and it's a single session-wide preference — "videos", not "this
              video" — so it can't leave the athlete wondering which it flipped. */}
          {video && ytId && (
            <button
              type="button"
              onClick={() => setShowVideos(!showVideos)}
              aria-pressed={showVideos}
              title={showVideos ? "Hide videos on every exercise" : "Show videos on every exercise"}
              style={howtoPill}
            >
              {showVideos ? "Hide videos" : "Show videos"}
            </button>
          )}
          {video && !ytId && <a href={video} target="_blank" rel="noreferrer" style={videoPill}>Watch video →</a>}
          {hasHowTo && <button type="button" onClick={() => setInfoOpen(open ? null : ex.id)} style={howtoPill}>{open ? "Hide how-to" : "How to perform"}</button>}
        </div>
        {hasHowTo && !open && (
          <p style={{ fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-secondary)", lineHeight: 1.5, margin: "6px 2px 0", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
            {cues ? cues[0] : instr}
          </p>
        )}
        {hasHowTo && open && (
          <div style={{ background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-sm)", padding: "12px", marginTop: "var(--space-2)" }}>
            {cues ? (
              <>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", lineHeight: 1.6 }}>
                  {cues.map((cue, i) => <li key={i}>{cue}</li>)}
                </ul>
                {commonMistake && (
                  <p style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", lineHeight: 1.6, margin: "var(--space-2) 0 0", fontWeight: 600 }}>
                    Common mistake: <span style={{ fontWeight: 400 }}>{commonMistake}</span>
                  </p>
                )}
              </>
            ) : (
              <p style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap" }}>{instr}</p>
            )}
            {/* Only "no video" as in "videos are on but this exercise has
                none" — with the feature flag off, saying so would read as a
                bug report for something that's intentionally disabled. */}
            {FEATURE_VIDEOS_ENABLED && !video && <div style={{ marginTop: "var(--gap-inline)", background: "var(--color-bg-surface)", border: "1px dashed var(--color-border-strong)", borderRadius: "6px", padding: "var(--space-2) 12px", ...meta }}>NO VIDEO AVAILABLE FOR THIS EXERCISE</div>}
          </div>
        )}
      </div>
    );
  }

  function renderExerciseCard(ex: Exercise) {
    const badge = roleBadge(ex.role);
    const timed = isTimed(ex);
    const distance = isDistance(ex);
    const arr = sets[ex.id] || [];
    const working = arr.filter(s => !s.warmup);
    const allDone = working.length > 0 && working.every(s => s.done);
    // A per-side movement needs a wider set column for the "1L"/"1R" markers.
    const perSide = isPerSide(ex);
    const cols = perSide ? "40px 1fr 1fr 48px" : "32px 1fr 1fr 48px";
    const editing = editingSets.has(ex.id);
    const onlySet = arr.length <= strideOf(ex.id);
    let wi = 0, mi = 0;
    return (
      <Card key={ex.id} id={`wb-${ex.id}`} data-workout-block tone="surface" padding="var(--space-3)" style={{ marginBottom: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--gap-inline)", gap: "var(--space-2)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", minWidth: 0, flexWrap: "wrap" }}>
            {badge && <Tag tone={badge.tone} size="sm">{badge.text}</Tag>}
            <h3 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, margin: 0 }}>{ex.name}</h3>
            {addedIds.has(ex.id) && <button type="button" onClick={() => removeAddedExercise(ex.id)} disabled={busyAdd} title="Remove this added exercise" style={removeBtn}>Remove</button>}
          </div>
          {timed && (() => {
            // Adjusts the prescription for every set not yet done — "make it 45
            // today" is one decision, not one per set.
            const pending = (arr.find(s => !s.done) ?? arr[0]);
            const current = Number(pending?.seconds) || ex.durationSeconds || 30;
            return (
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }} title="Time per set">
                <span style={meta}>TIME</span>
                <button type="button" onClick={() => setExerciseDuration(ex.id, current - 5)} aria-label="Decrease time per set" style={stepBtn}>−</button>
                <span style={{ color: "var(--color-text-secondary)", fontFamily: "var(--font-mono)", fontSize: "var(--text-label-size)", fontVariantNumeric: "tabular-nums", minWidth: "42px", textAlign: "center" }}>{formatDuration(current)}</span>
                <button type="button" onClick={() => setExerciseDuration(ex.id, current + 5)} aria-label="Increase time per set" style={stepBtn}>+</button>
              </div>
            );
          })()}
          {distance && (() => {
            // Same idea as the TIME control above, for a movement measured by
            // ground covered rather than held — "make every carry 25m today"
            // is one decision too.
            const pending = (arr.find(s => !s.done) ?? arr[0]);
            const current = Number(pending?.distance) || ex.distanceMeters || 20;
            return (
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }} title="Distance per set">
                <span style={meta}>DISTANCE</span>
                <button type="button" onClick={() => setExerciseDistance(ex.id, current - 5)} aria-label="Decrease distance per set" style={stepBtn}>−</button>
                <span style={{ color: "var(--color-text-secondary)", fontFamily: "var(--font-mono)", fontSize: "var(--text-label-size)", fontVariantNumeric: "tabular-nums", minWidth: "42px", textAlign: "center" }}>{formatDistance(current)}</span>
                <button type="button" onClick={() => setExerciseDistance(ex.id, current + 5)} aria-label="Increase distance per set" style={stepBtn}>+</button>
              </div>
            );
          })()}
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }} title="Rest between sets">
            <span style={meta}>REST</span>
            <button type="button" onClick={() => setExerciseRest(ex.id, (restByExercise[ex.id] ?? DEFAULT_REST) - 15)} aria-label="Decrease rest" style={stepBtn}>−</button>
            <span style={{ color: "var(--color-text-secondary)", fontFamily: "var(--font-mono)", fontSize: "var(--text-label-size)", fontVariantNumeric: "tabular-nums", minWidth: "42px", textAlign: "center" }}>{formatTime(restByExercise[ex.id] ?? DEFAULT_REST)}</span>
            <button type="button" onClick={() => setExerciseRest(ex.id, (restByExercise[ex.id] ?? DEFAULT_REST) + 15)} aria-label="Increase rest" style={stepBtn}>+</button>
          </div>
        </div>

        {infoBlock(ex)}

        <div style={{ display: "grid", gridTemplateColumns: cols, gap: "8px", marginBottom: "8px" }}>
          <div style={{ ...micro, textAlign: "center" }}>SET</div>
          <div style={{ ...micro, textAlign: "center" }}>{timed ? "TIME" : distance ? "METRES" : "REPS"}</div>
          <div style={{ ...micro, textAlign: "center" }}>KG</div>
          <div></div>
        </div>
        {setRows(arr, strideOf(ex.id)).map(({ entry: set, index: idx, side }) => {
          // The round number only advances on the left entry, so a per-side
          // movement reads "1L, 1R, 2L, 2R" rather than "1, 2, 3, 4".
          const n = side === "R" ? (set.warmup ? wi : mi) : (set.warmup ? ++wi : ++mi);
          const label = `${set.warmup ? "W" : ""}${n}${side ?? ""}`;
          const sideName = side ? ` ${SIDE_LABELS[side]}` : "";
          const numColor = set.done ? "var(--color-brand-primary)" : set.warmup ? "var(--color-brand-secondary)" : "var(--color-text-muted)";
          return (
            <Fragment key={idx}>
            <SetRow
              cols={cols}
              style={{ background: set.warmup ? "rgba(78,130,127,0.08)" : "transparent" }}
              labelCell={
                <div
                  style={{ color: numColor, fontFamily: "var(--font-mono)", fontSize: "var(--text-label-size)", textAlign: "center", fontWeight: 700 }}
                  title={`${set.warmup ? "Warm-up set" : "Working set"}${sideName && ` —${sideName.toLowerCase()} side`}`}
                >
                  {label}
                </div>
              }
              valueCell={
                timed ? (
                  <SetTimer
                    target={timerTarget(set, ex)}
                    recorded={set.done ? Number(set.seconds) || null : null}
                    disabled={set.done}
                    label={`set ${label}${sideName} of ${ex.name}`}
                    onStop={(held, completed) => recordHeld(ex.id, idx, held, completed)}
                  />
                ) : distance ? (
                  <input
                    value={set.distance ?? ""}
                    onChange={e => updateSet(ex.id, idx, "distance", e.target.value)}
                    placeholder="m"
                    inputMode="numeric"
                    aria-label={`Distance in metres, set ${label}`}
                    style={{ ...cellInput, opacity: set.done ? 0.5 : 1 }}
                  />
                ) : (
                  <input
                    value={set.reps}
                    onChange={e => updateSet(ex.id, idx, "reps", e.target.value)}
                    inputMode="numeric"
                    aria-label={`Reps, set ${label}`}
                    style={{ ...cellInput, opacity: set.done ? 0.5 : 1 }}
                  />
                )
              }
              load={set.load}
              onLoadChange={(v) => updateSet(ex.id, idx, "load", v)}
              loadAriaLabel={`Load, set ${label}${sideName}`}
              done={set.done}
              onToggleDone={() => toggleSet(ex.id, idx)}
              tickAriaLabel={`Mark set ${label}${sideName} done`}
            />
            {editing && !onlySet && (
              <RemoveSetRow label={`set ${label}${sideName}`} onRemove={() => removeSet(ex.id, idx, `set ${label}${sideName} of ${ex.name}`)} />
            )}
            </Fragment>
          );
        })}

        {removedSet && removedSet.exId === ex.id && (
          <Notice tone="info" label="SET REMOVED" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--gap-inline)" }}>
            <span>Removed {removedSet.label}.</span>
            <Button variant="outline" size="sm" onClick={undoRemove}>Undo</Button>
          </Notice>
        )}

        <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--gap-inline)", flexWrap: "wrap" }}>
          <button type="button" onClick={() => addRound([ex.id])} style={addBtn}>Add set</button>
          {!groupIdOf(ex.id) && <button type="button" onClick={() => openPicker(ex.id)} style={addBtn}>Superset</button>}
          <button type="button" onClick={() => toggleEditSets(ex.id)} aria-pressed={editing} style={addBtn}>
            {editing ? "Done editing" : "Edit sets"}
          </button>
          <button type="button" onClick={() => logAllAndNext([ex.id])} style={completeBtn(allDone)}>
            {allDone ? "Next exercise ↓" : "Log all & next"}
          </button>
        </div>
      </Card>
    );
  }

  // Sections drive the tabs, the exercise cards and the autosave checkpoint.
  // Derived above the loading gate because the checkpoint hook below it must
  // run on every render, including the loading one — hooks can't sit after an
  // early return. Built from the swapped view, so travel-mode stand-ins are
  // what gets rendered, counted and checkpointed.
  //
  // Memoised on (session, swaps) rather than recomputed on every render: this
  // runs applySwaps and a full section/exercise walk over the whole session,
  // and this component re-renders on every keystroke in any reps/load/
  // distance box anywhere on the page (all of it lives in `sets` state here),
  // not just when the session or a swap actually changes.
  const sections = useMemo(
    () => (session ? sectionsFromSession(trainedSession(session)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trainedSession is a stable closure over `session`/`swaps`, both already listed.
    [session, swaps],
  );

  // Which exercises rest together. A superset rests at the end of the round,
  // and the grouping isn't visible from a set-tick alone — see lib/workout/supersets.
  const restPeers = supersetPeers(sections, supersetGroups);

  // Entries per round, per exercise: two for a timed per-side movement (left,
  // then right), one for everything else. Built from the trained sections so a
  // travel-mode stand-in is measured the same way as the slot it fills.
  const strideById: Record<string, number> = {};
  for (const sec of sections) for (const ex of sec.exercises) strideById[ex.id] = setStride(ex);
  const strideOf = (exId: string) => strideById[exId] ?? 1;

  // What's left, for the overlay and the count on the button that opens it.
  const overview = workoutOverview(sections, sets, sectionDone);

  // Crash-safe logging: the workout is written to the database each time an
  // exercise or a section is completed, so an interrupted session can be picked
  // up where it stopped instead of being lost. The signature is what makes that
  // "on completion" rather than "on every keystroke" — see lib/workout/progress.
  const progressSignature = checkpointSignature(sections, sets, sectionDone, roundsBySection);
  // Kept in a ref, refreshed after each render: the checkpoint reads the
  // snapshot when it saves, and reading the session clock during render isn't
  // allowed (Date.now is impure).
  const snapshotRef = useRef<(() => SnapshotPayload) | null>(null);
  // The same snapshot, written to this device instead of the network. Held in a
  // ref alongside it so both are rebuilt from one place and can never describe
  // different sessions.
  const mirrorRef = useRef<() => void>(() => {});
  useEffect(() => {
    snapshotRef.current = () => ({
      state: {
        version: PROGRESS_VERSION,
        sets,
        roundsBySection,
        roundEx,
        sectionDone,
        addedIds: [...addedIds],
        supersetGroups,
        // Stand-ins are client-side until submit, so the checkpoint is the only
        // record of them — without this a resumed session loses the swap and
        // every set logged against it.
        swaps,
      },
      durationSeconds: liveDurationSeconds(),
    });
    mirrorRef.current = () => {
      const snapshot = snapshotRef.current;
      if (!inProgress || !sessionId || !snapshot) return;
      const { state, durationSeconds } = snapshot();
      writeActiveSession({ sessionId, state, durationSeconds, paused, activeTab });
    };
  });

  /**
   * Mirror the live session after every render.
   *
   * Every render, not every completion: this is the copy that has to survive a
   * reload, so a rep typed but not ticked is exactly the thing it exists to
   * keep. It doubles as the clock's heartbeat — the duration ticks once a
   * second, which re-renders, which re-mirrors — so a resumed session picks up
   * within a second of where it left off without a timer of its own.
   *
   * localStorage is synchronous and the payload is a few kilobytes; the write
   * is cheaper than the fetch it is standing in for, and it happens whether or
   * not there is a network. The server checkpoint is unchanged and still runs
   * on completions (see lib/workout/useSessionProgress).
   */
  useEffect(() => { mirrorRef.current(); });
  const { saveState, saveNow: saveProgressNow, clear: clearProgress } = useSessionProgress({
    sessionId,
    enabled: inProgress,
    signature: progressSignature,
    snapshotRef,
  });

  /**
   * Pick up the checkpoint the athlete was offered. The restore itself is the
   * effect above; this only decides what to hand it — the server draft's own
   * duration, running, from the first section.
   */
  function resumeSession() {
    if (!savedProgress) return;
    primeAudio(); // a tap, so this is where audio gets unlocked
    setPendingRestore({ state: savedProgress.state, elapsed: savedProgress.durationSeconds, paused: false, tab: 0 });
    setSavedProgress(null);
  }

  /** Discard the checkpoint — both copies of it — and run the session from the top. */
  function startFresh() {
    setSavedProgress(null);
    clearActiveSession(sessionId ?? undefined);
    void clearProgress();
    startSession();
  }

  if (loading) return <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", display: "flex", alignItems: "center", justifyContent: "center" }}><p style={{ color: "var(--color-text-muted)", fontFamily: "var(--font-body)" }}>Loading…</p></div>;

  const ratingKeys = [
    { key: "energy", label: "Energy level" },
    { key: "sleep", label: "Sleep quality" },
    { key: "soreness", label: "Soreness" },
    { key: "motivation", label: "Motivation" },
    { key: "difficulty", label: "Perceived difficulty" },
  ];

  // Derived from the swapped view, so the focus and the kit list describe the
  // session the athlete is actually about to do. `sections` is not here — the
  // checkpoint needs it above the loading gate.
  const trainedExercises = session ? trainedSession(session).exercises : [];
  const focusLine = session ? focusSummary(trainedExercises) : "";
  const equipmentList = session ? equipmentSummary(trainedExercises) : [];
  // The programmed plan, before any stand-ins — what the travel-mode dropdowns
  // hang off, since a swap is always expressed against its programmed slot.
  const programmedSections = session ? sectionsFromSession(session) : [];
  const libraryItems: LibraryItem[] = library ?? [];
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
      ? `AMRAP${s.timeCapSeconds ? ` · ${Math.round(s.timeCapSeconds / 60)} MIN CAP` : ""} — AS MANY ROUNDS AS POSSIBLE`
      : `INTERVAL · ${s.workSeconds ?? 0}S WORK / ${s.restSeconds ?? 0}S REST · ${s.setsPerRound ?? 1} SET${(s.setsPerRound ?? 1) === 1 ? "" : "S"} × ${s.rounds ?? 0} ROUND${(s.rounds ?? 0) === 1 ? "" : "S"}`;
    return (
      <div style={{ border: "1px solid var(--color-status-success)", borderRadius: "var(--radius-md)", padding: "12px", marginBottom: "12px", background: "var(--color-status-success-wash)" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)", color: "var(--color-status-success)", marginBottom: "var(--gap-inline)" }}>{header}</div>
        {s.type === "amrap" && (s.timeCapSeconds ?? 0) > 0 && (
          <AmrapTimer seconds={s.timeCapSeconds ?? 0} onComplete={() => setSectionDone((p) => ({ ...p, [s.key]: true }))} />
        )}
        {s.type === "interval" && (
          <div style={{ marginBottom: "var(--gap-inline)" }}>
            <RoundTimer initial={{ work: s.workSeconds ?? 40, rest: s.restSeconds ?? 20, sets: s.setsPerRound ?? 1, rounds: s.rounds ?? 5, roundRest: s.roundRestSeconds ?? 0 }}
              onComplete={() => setSectionDone((p) => ({ ...p, [s.key]: true }))} />
          </div>
        )}
        {/* Completion — auto-set when the timer finishes; tap to override. */}
        <button type="button" onClick={() => setSectionDone((p) => ({ ...p, [s.key]: !p[s.key] }))}
          aria-pressed={!!sectionDone[s.key]}
          style={{ width: "100%", padding: "12px", marginBottom: "var(--gap-inline)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", fontWeight: 600, cursor: "pointer", transition: "var(--transition-colors)",
            border: "1px solid " + (sectionDone[s.key] ? "var(--color-status-success)" : "var(--color-border-strong)"),
            background: sectionDone[s.key] ? "var(--color-status-success)" : "transparent",
            color: sectionDone[s.key] ? "var(--color-status-success-on)" : "var(--color-text-secondary)" }}>
          {sectionDone[s.key] ? "Section complete — tap to undo" : "Mark section complete"}
        </button>
        {/* Rounds-completed counter is only for AMRAP (interval runs a fixed number of rounds). */}
        {s.type === "amrap" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-sm)", padding: "var(--gap-inline) 14px", marginBottom: "var(--gap-inline)" }}>
            <span style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", fontWeight: 600 }}>Rounds completed</span>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--gap-inline)" }}>
              <button type="button" onClick={() => setRounds(done - 1)} aria-label="Decrease rounds" style={{ ...stepBtn, width: "30px", height: "30px", fontSize: "18px" }}>−</button>
              <span style={{ fontFamily: "var(--font-display)", fontSize: "26px", fontWeight: 700, color: "var(--color-status-success)", minWidth: "28px", textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{done}</span>
              <button type="button" onClick={() => setRounds(done + 1)} aria-label="Increase rounds" style={{ ...stepBtn, width: "30px", height: "30px", fontSize: "18px" }}>+</button>
            </div>
          </div>
        )}
        {/* Per-round exercise prescription (editable reps/load) + instructions */}
        {s.exercises.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "4px" }}>
            <span style={{ flex: 1 }} />
            <div style={{ ...micro, width: "56px", textAlign: "center" }}>REPS</div>
            <div style={{ ...micro, width: "56px", textAlign: "center" }}>KG</div>
          </div>
        )}
        {s.exercises.map((ex) => {
          const inp = roundEx[ex.id] ?? { reps: ex.reps, load: ex.loadTarget?.toString() ?? "" };
          return (
            <div key={ex.id} style={{ padding: "var(--space-2) 0", borderBottom: "var(--border-hairline)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-primary)" }}>{ex.name}</span>
                  {/* The editable box below starts from the low end of a range
                      ("6-8" -> "6") so it has one number to count down from —
                      this line is the one place the full prescribed range is
                      still shown as plain, unmissable text. */}
                  <span style={{ ...meta, display: "block" }}>Target: {ex.reps} reps{ex.loadTarget ? ` @ ${ex.loadTarget}kg` : ""}</span>
                </span>
                <input value={inp.reps} onChange={(e) => setRoundEx((p) => ({ ...p, [ex.id]: { ...inp, reps: e.target.value } }))} title="Reps per round" inputMode="numeric" aria-label={`Reps per round, ${ex.name}`} style={{ ...cellInput, width: "56px", padding: "7px 8px" }} />
                <input value={inp.load} onChange={(e) => setRoundEx((p) => ({ ...p, [ex.id]: { ...inp, load: e.target.value } }))} placeholder="kg" title="Load" inputMode="decimal" aria-label={`Load, ${ex.name}`} style={{ ...cellInput, width: "56px", padding: "7px 8px" }} />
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
    // A round is one set of each movement — but a per-side movement puts two
    // entries in its round (left, then right), so rounds are counted in strides
    // rather than raw set positions. Counting by array length would show the
    // right side of round 1 as its own round and knock the block out of step.
    const maxLen = Math.max(0, ...s.exercises.map((ex) => roundCount((sets[ex.id] || []).length, strideOf(ex.id))));
    // One column width across the whole block, so a clock sitting beside a reps
    // box doesn't leave the grid ragged.
    const cols = s.exercises.some((ex) => isTimed(ex) || isDistance(ex)) ? "1fr 76px 64px 48px" : "1fr 64px 64px 48px";
    const exIds = s.exercises.map((e) => e.id);
    const done = allWorkingDone(exIds);
    const editing = editingSets.has(exIds[0]);
    return (
      <div id={`wb-${exIds[0]}`} data-workout-block style={{ border: "1px solid var(--color-brand-secondary)", borderRadius: "var(--radius-md)", padding: "var(--gap-inline)", marginBottom: "12px", background: "rgba(78,130,127,0.06)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)", padding: "2px 4px 8px" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)", color: "var(--color-brand-secondary)", textTransform: "uppercase" }}>
            {clientGroupId ? "SUPERSET" : s.label} · ONE SET OF EACH IN ORDER, THEN REPEAT
          </div>
          {clientGroupId && <button type="button" onClick={() => ungroup(clientGroupId)} title="Split back into separate exercises" style={{ ...addBtn, fontSize: "var(--text-meta-size)", padding: "4px 10px", flexShrink: 0 }}>Ungroup</button>}
        </div>

        {/* Prominent instructions / video for each exercise in the superset,
            with a per-exercise "add set" (grows just this movement — "Add round"
            below grows every movement in the block together). */}
        {s.exercises.map((ex) => (
          <div key={`vi-${ex.id}`} style={{ padding: "0 2px 4px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)", marginBottom: "2px" }}>
              <span style={{ fontSize: "var(--text-eyebrow-size)", fontWeight: 600, color: "var(--color-text-primary)" }}>{ex.name}</span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                <button type="button" onClick={() => addRound([ex.id])} title={`Add a set of ${ex.name} only`} style={{ ...addBtn, fontSize: "var(--text-meta-size)", padding: "4px 10px" }}>Add set</button>
                {addedIds.has(ex.id) && <button type="button" onClick={() => removeAddedExercise(ex.id)} disabled={busyAdd} title="Remove this added exercise" style={removeBtn}>Remove</button>}
              </div>
            </div>
            {infoBlock(ex)}
          </div>
        ))}

        {Array.from({ length: maxLen }, (_, i) => (
          <div key={i} style={{ marginBottom: "var(--gap-inline)" }}>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-brand-secondary)", marginBottom: "var(--space-1)" }}>ROUND {i + 1}</div>
            {s.exercises.flatMap((ex) => {
              const arr = sets[ex.id] || [];
              const stride = strideOf(ex.id);
              const timed = isTimed(ex);
              const distance = isDistance(ex);
              const onlySet = arr.length <= stride;
              return roundRows(arr, stride, i)
                .map(({ entry: set, index: j, side }) => {
                  const label = side ? `${ex.name} · ${SIDE_LABELS[side]}` : ex.name;
                  return (
                    <Fragment key={`${ex.id}-${j}`}>
                    <SetRow
                      cols={cols}
                      style={{ marginBottom: "6px", background: "var(--color-bg-page)", border: "var(--border-hairline)", padding: "6px 8px" }}
                      labelCell={
                        <span style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
                      }
                      valueCell={
                        // A held or distance-based movement gets its own control
                        // inside the block too. It only ever had one on a lone
                        // exercise card, so a plank or carry supersetted with
                        // anything fell back to a reps box.
                        timed ? (
                          <SetTimer
                            target={timerTarget(set, ex)}
                            recorded={set.done ? Number(set.seconds) || null : null}
                            disabled={set.done}
                            label={`${label} round ${i + 1}`}
                            onStop={(held, completed) => recordHeld(ex.id, j, held, completed)}
                          />
                        ) : distance ? (
                          <input
                            value={set.distance ?? ""}
                            onChange={(e) => updateSet(ex.id, j, "distance", e.target.value)}
                            placeholder="m"
                            title="Distance (m)"
                            inputMode="numeric"
                            aria-label={`Distance in metres, ${label} round ${i + 1}`}
                            style={{ ...cellInput, padding: "7px 6px", opacity: set.done ? 0.5 : 1 }}
                          />
                        ) : (
                          <input
                            value={set.reps}
                            onChange={(e) => updateSet(ex.id, j, "reps", e.target.value)}
                            title="Reps"
                            inputMode="numeric"
                            aria-label={`Reps, ${label} round ${i + 1}`}
                            style={{ ...cellInput, padding: "7px 6px", opacity: set.done ? 0.5 : 1 }}
                          />
                        )
                      }
                      load={set.load}
                      onLoadChange={(v) => updateSet(ex.id, j, "load", v)}
                      loadAriaLabel={`Load, ${label} round ${i + 1}`}
                      loadInputStyle={{ padding: "7px 6px" }}
                      done={set.done}
                      onToggleDone={() => toggleSet(ex.id, j)}
                      tickAriaLabel={`Mark ${label} round ${i + 1} done`}
                    />
                    {editing && !onlySet && (
                      <RemoveSetRow
                        label={`round ${i + 1} of ${label}`}
                        onRemove={() => removeSet(ex.id, j, `round ${i + 1} of ${label}`)}
                      />
                    )}
                    </Fragment>
                  );
                });
            })}
          </div>
        ))}

        {removedSet && exIds.includes(removedSet.exId) && (
          <Notice tone="info" label="SET REMOVED" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--gap-inline)" }}>
            <span>Removed {removedSet.label}.</span>
            <Button variant="outline" size="sm" onClick={undoRemove}>Undo</Button>
          </Notice>
        )}

        <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-1)", flexWrap: "wrap" }}>
          <button type="button" onClick={() => addRound(exIds)} style={addBtn}>Add round</button>
          <button type="button" onClick={() => openPicker(exIds[0])} style={addBtn}>Add exercise</button>
          <button type="button" onClick={() => toggleEditSets(exIds[0])} aria-pressed={editing} style={addBtn}>
            {editing ? "Done editing" : "Edit sets"}
          </button>
          <button type="button" onClick={() => logAllAndNext(exIds)} style={completeBtn(done)}>
            {done ? "Next exercise ↓" : "Log all & next"}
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
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
          <Button variant="outline" size="sm" onClick={() => guardedLeave("/today")}>Back</Button>
          <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{showFeedback ? "How did that go?" : session?.name}</h1>
        </div>
        {started && !showFeedback && (
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexShrink: 0 }}>
            {/* Autosave state. Quiet by design — it only earns attention when a
                save has failed, which is the one case the athlete can act on. */}
            {saveState !== "idle" && (
              <span
                title={saveState === "error"
                  ? "Couldn't save your progress — it'll retry as you complete the next exercise."
                  : "Your progress is saved after each exercise and section."}
                style={{ ...micro, whiteSpace: "nowrap", color: saveState === "error" ? "var(--color-status-danger)" : "var(--color-text-muted)" }}
              >
                {saveState === "saving" ? "SAVING…" : saveState === "saved" ? "SAVED" : "NOT SAVED"}
              </span>
            )}
            <div title="Session time" style={{ display: "flex", alignItems: "center", gap: "6px", color: paused ? "var(--color-status-danger)" : "var(--color-text-secondary)", fontFamily: "var(--font-mono)", fontSize: "var(--text-body-sm-size)", fontVariantNumeric: "tabular-nums" }}>
              {formatTime(elapsed)}
            </div>
            <Button variant={paused ? "primary" : "outline"} size="sm" onClick={togglePause} title={paused ? "Resume" : "Pause"}>
              {paused ? "Resume" : "Pause"}
            </Button>
          </div>
        )}
      </div>
      <div style={{ padding: "var(--gap-section)", maxWidth: "640px", margin: "0 auto", paddingBottom: rest ? (compact ? "76px" : "110px") : "var(--gap-section)" }}>
        {!started ? (
          <div style={{ textAlign: "center", padding: compact ? "var(--space-3) 0" : "var(--space-7) 0" }}>
            {countdown === null ? (
              <>
                <div style={{ ...eyebrow, color: "var(--color-brand-accent)" }}>READY TO TRAIN</div>
                <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)", margin: "var(--space-2) 0 2px" }}>{session?.name}</h2>
                <p style={{ ...meta, marginBottom: focusLine || equipmentList.length ? "14px" : "var(--gap-section)" }}>
                  {session?.exercises.length ?? 0} EXERCISE{(session?.exercises.length ?? 0) === 1 ? "" : "S"} · {sections.length} SECTION{sections.length === 1 ? "" : "S"}
                </p>

                {focusLine && (
                  <div style={{ textAlign: "left", marginBottom: "var(--gap-inline)" }}>
                    <div style={{ ...micro, marginBottom: "3px" }}>FOCUS</div>
                    <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-secondary)", margin: 0, lineHeight: 1.4 }}>{focusLine}</p>
                  </div>
                )}

                {equipmentList.length > 0 && (
                  <div style={{ textAlign: "left", marginBottom: "var(--gap-section)" }}>
                    <div style={{ ...micro, marginBottom: "5px" }}>EQUIPMENT NEEDED</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                      {equipmentList.map((eq) => (
                        <Tag key={eq} tone="neutral" size="sm">{eq}</Tag>
                      ))}
                    </div>
                  </div>
                )}

                {/* Travel mode. Off, the plan below is exactly what's
                    programmed; on, every exercise offers stand-ins that don't
                    need the kit you haven't got. */}
                <Card tone="surface" padding="12px 14px" style={{ textAlign: "left", marginBottom: "var(--gap-inline)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-3)" }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ ...eyebrow, color: "var(--color-brand-accent)", marginBottom: "2px" }}>TRAVEL MODE</div>
                      <p id="travel-mode-hint" style={{ ...micro, margin: 0, textTransform: "none", letterSpacing: 0 }}>
                        {travelMode
                          ? "Swap any exercise for one you can do with the kit that's here. Today only — your program doesn't change."
                          : "Away from your gym? Turn this on to swap exercises for ones you can actually do."}
                      </p>
                    </div>
                    <Switch
                      checked={travelMode}
                      onChange={(next) => void toggleTravelMode(next)}
                      label="Travel mode"
                      describedBy="travel-mode-hint"
                    />
                  </div>
                </Card>

                <div style={{ textAlign: "left", marginBottom: "28px" }}>
                  {(travelMode ? programmedSections : sections).map((s) => (
                    <Card key={s.key} tone="surface" padding="12px 14px" style={{ marginBottom: "var(--gap-inline)" }}>
                      <div style={{ ...eyebrow, color: "var(--color-brand-accent)", marginBottom: "6px", textTransform: "uppercase" }}>{s.label}</div>
                      {s.exercises.map((ex) => {
                        const swap = swaps[ex.id];
                        // Alternatives are for the *programmed* exercise: the
                        // list mustn't change just because a stand-in is picked.
                        const alternatives = travelMode
                          ? findAlternatives(
                              {
                                libraryExerciseId: ex.libraryExerciseId,
                                name: ex.name,
                                category: ex.library?.category ?? null,
                                muscleGroup: ex.library?.muscleGroup ?? null,
                                equipment: ex.library?.equipment ?? null,
                              },
                              libraryItems,
                            )
                          : [];
                        return (
                          <div key={ex.id} style={{ padding: travelMode ? "6px 0" : "3px 0", fontSize: "var(--text-label-size)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--gap-inline)" }}>
                              <span style={{ color: "var(--color-text-primary)" }}>
                                {swap ? swap.name : ex.name}
                                {swap && (
                                  <span style={{ ...meta, display: "block" }}>instead of {ex.name}</span>
                                )}
                              </span>
                              {/* The prescription is the programmed one — a
                                  stand-in changes the movement, not the work. */}
                              <span style={{ ...meta, flexShrink: 0 }}>{isRoundsType(s.type) ? `${ex.reps} reps` : `${ex.warmupSets ? `${ex.warmupSets}+` : ""}${ex.sets}×${ex.reps}${!swap && ex.loadTarget ? ` @ ${ex.loadTarget}kg` : ""}`}</span>
                            </div>
                            {travelMode && (
                              alternatives.length > 0 ? (
                                <Select
                                  aria-label={`Alternative for ${ex.name}`}
                                  value={swap?.libraryExerciseId ?? ""}
                                  onChange={(e) => substitute(ex.id, e.target.value)}
                                  style={{ marginTop: "6px", fontSize: "var(--text-label-size)", padding: "8px 10px", paddingRight: "30px" }}
                                >
                                  <option value="">{ex.name} (as programmed)</option>
                                  {alternatives.map((a) => (
                                    <option key={a.exercise.id} value={a.exercise.id}>
                                      {a.exercise.name} — {a.equipmentLabel}
                                    </option>
                                  ))}
                                </Select>
                              ) : (
                                <p style={{ ...micro, margin: "6px 0 0", textTransform: "none", letterSpacing: 0 }}>
                                  {library ? "No stand-in in the library for this one." : "Loading alternatives…"}
                                </p>
                              )
                            )}
                          </div>
                        );
                      })}
                    </Card>
                  ))}
                </div>
                {savedProgress ? (
                  <Card tone="surface" padding="var(--space-4)" style={{ textAlign: "left", marginBottom: "var(--gap-inline)" }}>
                    <div style={{ ...eyebrow, color: "var(--color-brand-accent)", marginBottom: "6px" }}>UNFINISHED SESSION</div>
                    <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-secondary)", margin: "0 0 var(--gap-inline)", lineHeight: 1.4 }}>
                      {(() => {
                        const { sets: setCount, exercises: exCount } = describeProgress(savedProgress.state);
                        return `You logged ${setCount} set${setCount === 1 ? "" : "s"}${exCount ? ` across ${exCount} completed exercise${exCount === 1 ? "" : "s"}` : ""} on ${new Date(savedProgress.updatedAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} and didn't finish. Pick up where you left off?`;
                      })()}
                    </p>
                    <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                      <Button variant="primary" onClick={resumeSession} style={{ flex: 1 }}>Resume session</Button>
                      <Button variant="outline" onClick={startFresh} style={{ flex: 1 }}>Start over</Button>
                    </div>
                  </Card>
                ) : (
                  <Button variant="primary" size="lg" onClick={startSession}>Start session</Button>
                )}
              </>
            ) : (
              <>
                <div style={{ ...eyebrow, color: "var(--color-brand-accent)", marginBottom: "var(--space-3)" }}>GET READY…</div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: compact ? "64px" : "110px", fontWeight: 800, letterSpacing: "-1px", color: "var(--color-brand-primary)", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{countdown}</div>
                <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-secondary)", margin: compact ? "var(--gap-inline) auto 0" : "var(--gap-section) auto 0", maxWidth: "320px", lineHeight: 1.5, textAlign: "center" }}>
                  Start your watch or wearable now to track your heart rate and activity for this session.
                </p>
              </>
            )}
          </div>
        ) : showFeedback ? (
          <>
            {summary && (
              <Card tone="surface" padding="var(--pad-tile)" style={{ textAlign: "center", marginBottom: "var(--gap-section)" }}>
                <div style={{ ...eyebrow, color: "var(--color-brand-accent)" }}>SESSION COMPLETE</div>
                <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", color: "var(--color-text-primary)", margin: "var(--space-2) 0 2px" }}>Another one in the bank</h2>
                <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-3)" }}>Great work.</p>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "var(--gap-section)" }}>
                  <Stat value={`${summary.volume.toLocaleString()} kg`} label="TOTAL LIFTED" />
                  <Stat value={String(summary.sets)} label="SETS" />
                  <Stat value={formatTime(summary.duration)} label="TIME" />
                  <Stat value={`${summary.energyKJ.toLocaleString()} kJ`} label="ENERGY" />
                  {summary.distanceKm > 0 && <Stat value={`~${summary.distanceKm} km`} label="DISTANCE" />}
                </div>
                <p style={{ ...micro, marginTop: "var(--gap-inline)", textTransform: "none", letterSpacing: "var(--text-micro-tracking)" }}>Energy is an estimate from your profile — Apple Health metrics will be used when connected.</p>
              </Card>
            )}
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-4)" }}>Your feedback trains the AI coach.</p>
            {ratingKeys.map(({ key, label }) => (
              <div key={key} style={{ marginBottom: "var(--gap-section)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "var(--space-2)" }}>
                  <label style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-label-size)", fontWeight: 600 }}>{label}</label>
                  <span style={{ color: "var(--color-brand-primary)", fontFamily: "var(--font-mono)", fontSize: "var(--text-label-size)", fontWeight: 700 }}>{(feedback as Record<string, unknown>)[key] as number}/5</span>
                </div>
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  {[1,2,3,4,5].map(n => {
                    const active = (feedback as Record<string, unknown>)[key] === n;
                    return (
                      <button key={n} type="button" onClick={() => setFeedback(prev => ({ ...prev, [key]: n }))} aria-pressed={active}
                        style={{ flex: 1, padding: "12px 0", border: active ? "1px solid var(--ochre)" : "var(--border-default)", background: active ? "var(--ochre)" : "transparent", color: active ? "var(--bark-950)" : "var(--color-text-secondary)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-body)", fontSize: "var(--text-body-sm-size)", fontWeight: 600, cursor: "pointer", transition: "var(--transition-colors)" }}>{n}</button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div style={{ marginBottom: "var(--gap-section)" }}>
              <label style={{ display: "block", color: "var(--color-text-secondary)", fontSize: "var(--text-label-size)", fontWeight: 600, marginBottom: "7px" }}>Notes (optional)</label>
              <textarea value={feedback.notes} onChange={e => setFeedback(prev => ({ ...prev, notes: e.target.value }))} placeholder="How did the session feel?" rows={3}
                style={{ width: "100%", background: "var(--color-bg-page)", border: "var(--border-default)", borderRadius: "var(--radius-sm)", color: "var(--color-text-primary)", fontFamily: "var(--font-body)", fontSize: "15px", padding: "12px 14px", outline: "none", resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <Button variant="primary" size="lg" fullWidth onClick={submitFeedback} disabled={saving} style={{ marginBottom: "12px" }}>
              {saving ? "Saving…" : "Save feedback"}
            </Button>
            <Button variant="outline" fullWidth onClick={() => router.push("/today")}>Skip</Button>
          </>
        ) : (
          <>
            {resumed && (
              <Notice tone="info" label="PICKED UP WHERE YOU LEFT OFF">
                Your session was still running, so nothing was lost — the clock and every set you
                logged have been restored.
              </Notice>
            )}
            {paused && (
              <Notice tone="danger" label="PAUSED" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)" }}>
                <span>Timer stopped</span>
                <Button variant="danger" size="sm" onClick={togglePause}>Resume</Button>
              </Notice>
            )}
            {timerOn && (
              <div style={{ marginBottom: "14px" }}>
                <Button variant="outline" size="sm" onClick={() => setShowTimer((v) => !v)} style={{ marginBottom: showTimer ? "var(--gap-inline)" : 0 }}>
                  {showTimer ? "Hide" : "Show"} round timer
                </Button>
                {showTimer && <RoundTimer initial={timerInitial} />}
              </div>
            )}
            {/* Section tabs — switching only changes what's shown; timers keep
                running. The overview sits at the head of the same row rather
                than in a row of its own: it's always reachable without costing
                a strip of a phone screen. */}
            {sections.length > 0 && (
              <div style={{ display: "flex", gap: "6px", overflowX: "auto", marginBottom: "14px", paddingBottom: "var(--space-1)" }}>
                <button type="button" onClick={openOverview}
                  title="See what's left in the workout"
                  style={{ flexShrink: 0, padding: "8px 14px", borderRadius: "var(--radius-full)", border: "1px solid var(--color-brand-secondary)", background: "transparent", color: "var(--color-brand-secondary)", fontFamily: "var(--font-mono)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", transition: "var(--transition-colors)" }}>
                  WHAT&apos;S LEFT{overview.remaining > 0 ? ` · ${overview.remaining}` : ""}
                </button>
                {sections.length > 1 && sections.map((s, i) => {
                  const rem = remainingInSection(s);
                  const active = i === currentTab;
                  const status = rem === 0 ? "✓" : isRoundsType(s.type) ? "•" : `· ${rem}`;
                  return (
                    <button key={s.key} type="button" onClick={() => selectTab(i)} aria-pressed={active}
                      style={{ flexShrink: 0, padding: "8px 14px", borderRadius: "var(--radius-full)", border: active ? "1px solid var(--ochre)" : "1px solid var(--color-border-strong)", background: active ? "var(--ochre)" : "var(--color-bg-page)", color: active ? "var(--bark-950)" : "var(--color-text-secondary)", fontFamily: "var(--font-body)", fontSize: "var(--text-eyebrow-size)", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", transition: "var(--transition-colors)" }}>
                      {s.label} {status}
                    </button>
                  );
                })}
              </div>
            )}
            {sections[currentTab] && renderSection(sections[currentTab])}
            {error && <p style={{ color: "var(--color-status-danger)", fontSize: "var(--text-label-size)", marginBottom: "12px" }}>{error}</p>}
            {/* Feeling good, or time left over. Sits above the finish button
                because that is the moment the decision gets made. */}
            <Button variant="outline" fullWidth onClick={openExtras} style={{ marginBottom: "var(--gap-inline)" }}>
              + Add more work
            </Button>
            {currentTab < sections.length - 1 ? (
              <Button variant="secondary" size="lg" fullWidth onClick={() => selectTab(currentTab + 1)}>
                Next section →
              </Button>
            ) : (
              <Button variant="primary" size="lg" fullWidth onClick={attemptFinish} disabled={saving}>
                {saving ? "Saving…" : "End workout"}
              </Button>
            )}
          </>
        )}
      </div>

      {/* What's left in the workout. A layer over the session rather than a
          trip through it — closing puts the athlete back exactly where they
          were, which is the whole reason it exists. Read-only on purpose: it
          answers a question, it doesn't move you. */}
      {showOverview && (
        <div style={scrim(60)} onClick={closeOverview}>
          <Card
            onClick={(e) => e.stopPropagation()}
            padding="0"
            style={{ maxWidth: "460px", width: "100%", maxHeight: "82vh", display: "flex", flexDirection: "column", boxShadow: "var(--shadow-md)" }}
          >
            <div style={{ padding: "var(--space-4) var(--space-4) var(--space-3)", borderBottom: "var(--border-hairline)" }}>
              <div style={{ ...eyebrow, color: "var(--color-brand-accent)" }}>WHAT&apos;S LEFT</div>
              {overviewTab === "workout" ? (
                <>
                  <h2 style={{ ...modalTitle, marginTop: "var(--space-2)", marginBottom: "4px" }}>
                    {overview.remaining === 0
                      ? "Everything's logged"
                      : `${overview.remaining} set${overview.remaining === 1 ? "" : "s"} to go`}
                  </h2>
                  <p style={{ ...meta, margin: 0 }}>{describeSets(overview.done, overview.total)} · {formatTime(elapsed)} ELAPSED</p>
                </>
              ) : (
                <>
                  <h2 style={{ ...modalTitle, marginTop: "var(--space-2)", marginBottom: "4px" }}>
                    {block
                      ? block.sessionsTotal - block.sessionsDone === 0
                        ? "Block complete"
                        : `${block.sessionsTotal - block.sessionsDone} session${block.sessionsTotal - block.sessionsDone === 1 ? "" : "s"} to go`
                      : blockLoaded ? "No block scheduled" : "Reading your block…"}
                  </h2>
                  <p style={{ ...meta, margin: 0 }}>
                    {block
                      ? `${block.sessionsDone} of ${block.sessionsTotal} done${block.week && block.totalWeeks ? ` · WEEK ${block.week} OF ${block.totalWeeks}` : ""}${block.focus ? ` · ${block.focus.toUpperCase()}` : ""}`
                      : " "}
                  </p>
                </>
              )}
              {/* Switching view is not leaving the workout: the overlay stays
                  open, nothing is written, and closing still lands the athlete
                  back on the set they were on. */}
              <div style={{ display: "flex", gap: "6px", marginTop: "var(--space-3)" }}>
                {([["workout", "This workout"], ["block", "The block"]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => (key === "block" ? showBlockTab() : setOverviewTab("workout"))}
                    aria-pressed={overviewTab === key}
                    style={{ flex: 1, padding: "8px", borderRadius: "var(--radius-sm)", border: overviewTab === key ? "1.5px solid var(--color-brand-primary)" : "var(--border-default)", background: overviewTab === key ? "var(--color-bg-surface)" : "var(--color-bg-page)", color: overviewTab === key ? "var(--color-brand-primary)" : "var(--color-text-secondary)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", fontWeight: 600, cursor: "pointer", transition: "var(--transition-colors)" }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {overviewTab === "block" ? (
              <div style={{ overflowY: "auto", overscrollBehavior: "contain", padding: "var(--space-3) var(--space-4)", flex: 1 }}>
                {!block ? (
                  <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-label-size)" }}>
                    {blockLoaded ? "This session isn't part of a scheduled block." : "Loading…"}
                  </p>
                ) : (
                  <>
                    {block.remainingThisWeek > 0 && (
                      <p style={{ ...meta, marginTop: 0, marginBottom: "var(--space-2)" }}>
                        {block.remainingThisWeek} LEFT THIS WEEK{block.missed > 0 ? ` · ${block.missed} MISSED` : ""}
                      </p>
                    )}
                    {block.upcoming.length === 0 ? (
                      <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-label-size)" }}>Nothing left scheduled — the block is done.</p>
                    ) : (
                      block.upcoming.map((s) => (
                        <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "var(--space-2)", padding: "6px 0", borderBottom: "var(--border-hairline)" }}>
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: "var(--text-label-size)", color: s.isToday ? "var(--color-brand-primary)" : "var(--color-text-primary)", fontWeight: s.isToday ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {s.sessionName}{s.isToday ? " · today" : ""}
                            </span>
                            <span style={{ ...micro, color: "var(--color-text-muted)" }}>
                              {shortDate(s.date)}{s.week ? ` · wk ${s.week}` : ""}{s.focus ? ` · ${s.focus}` : ""}
                            </span>
                          </span>
                          {s.missed && <span style={{ ...micro, flexShrink: 0, color: "var(--color-text-secondary)" }}>MISSED</span>}
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            ) : (
            <div style={{ overflowY: "auto", overscrollBehavior: "contain", padding: "var(--space-3) var(--space-4)", flex: 1 }}>
              {overview.sections.map((s) => {
                const current = s.key === overview.currentSectionKey;
                return (
                  <div key={s.key} style={{ marginBottom: "var(--gap-inline)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "var(--space-2)" }}>
                      <span style={{ ...eyebrow, color: current ? "var(--color-brand-accent)" : "var(--color-text-muted)", textTransform: "uppercase" }}>
                        {s.label}{current ? " · HERE" : ""}
                      </span>
                      <span style={{ ...meta, flexShrink: 0, color: s.complete ? "var(--color-status-success)" : "var(--color-text-secondary)" }}>
                        {s.complete ? "DONE" : s.rounds ? "NOT MARKED DONE" : `${s.total - s.done} LEFT`}
                      </span>
                    </div>
                    {s.exercises.map((e) => (
                      <div key={e.id} style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-2)", padding: "3px 0", fontSize: "var(--text-label-size)" }}>
                        <span style={{ color: e.complete ? "var(--color-text-muted)" : "var(--color-text-primary)", textDecoration: e.complete ? "line-through" : "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {e.name}
                        </span>
                        <span style={{ ...meta, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
                          {s.rounds ? (s.complete ? "✓" : "—") : `${e.done}/${e.total}`}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
            )}

            <div style={{ padding: "var(--space-3) var(--space-4) var(--space-4)", borderTop: "var(--border-hairline)" }}>
              <Button variant="primary" fullWidth onClick={closeOverview}>Back to my set</Button>
            </div>
          </Card>
        </div>
      )}

      {/* Confirm finishing with sets remaining */}
      {confirmStop && (
        <div style={scrim(40)}>
          <Card padding="var(--space-4)" style={{ maxWidth: "340px", width: "100%", boxShadow: "var(--shadow-md)" }}>
            <h2 style={modalTitle}>Finish with sets remaining?</h2>
            <p style={modalBody}>
              You still have {remainingSets()} set{remainingSets() === 1 ? "" : "s"} not logged. Finishing now stops the session and saves only what you completed.
            </p>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button variant="outline" onClick={() => setConfirmStop(false)} style={{ flex: 1 }}>Keep going</Button>
              <Button variant="danger" onClick={doFinish} disabled={saving} style={{ flex: 1 }}>Finish anyway</Button>
            </div>
          </Card>
        </div>
      )}

      {/* Leaving mid-session — offer to complete instead of losing the session */}
      {pendingLeave !== null && (
        <div style={scrim(50)} onClick={() => setPendingLeave(null)}>
          <Card onClick={(e) => e.stopPropagation()} padding="var(--space-4)" style={{ maxWidth: "360px", width: "100%", textAlign: "center", boxShadow: "var(--shadow-md)" }}>
            <div style={{ ...eyebrow, color: "var(--color-brand-accent)" }}>SESSION IN PROGRESS</div>
            <h2 style={{ ...modalTitle, marginTop: "var(--space-2)" }}>Complete this session?</h2>
            <p style={modalBody}>
              You&apos;ve started this workout but haven&apos;t finished. Do you want to log and complete it now?
              {saveState !== "error" && " Everything you've completed so far is saved, so you can come back to it."}
            </p>
            <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: "var(--gap-inline)" }}>
              <Button variant="outline" onClick={() => setPendingLeave(null)} style={{ flex: 1 }}>Keep training</Button>
              <Button variant="primary" onClick={() => { setPendingLeave(null); doFinish(); }} disabled={saving} style={{ flex: 1 }}>Complete session</Button>
            </div>
            {/* Leaves the checkpoint in place — the session isn't logged as
                history, but it is offered back for resuming. */}
            <Button variant="ghost" fullWidth onClick={leaveWithoutSaving} style={{ color: "var(--color-text-secondary)" }}>Finish later</Button>
          </Card>
        </div>
      )}

      {/* Confirm jumping ahead with the current section unfinished */}
      {pendingTab !== null && sections[currentTab] && sections[pendingTab] && (
        <div style={scrim(40)}>
          <Card padding="var(--space-4)" style={{ maxWidth: "340px", width: "100%", boxShadow: "var(--shadow-md)" }}>
            <h2 style={modalTitle}>Move on to {sections[pendingTab].label}?</h2>
            <p style={modalBody}>
              {isRoundsType(sections[currentTab].type)
                ? `${sections[currentTab].label} isn't marked complete yet.`
                : `You still have ${remainingInSection(sections[currentTab])} set${remainingInSection(sections[currentTab]) === 1 ? "" : "s"} to log in ${sections[currentTab].label}.`}
            </p>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button variant="outline" onClick={() => setPendingTab(null)} style={{ flex: 1 }}>Keep going</Button>
              <Button variant="primary" onClick={() => { setActiveTab(pendingTab); setPendingTab(null); }} style={{ flex: 1 }}>Move on</Button>
            </div>
          </Card>
        </div>
      )}

      {/* Exercise picker — suggested extras, another exercise in the workout to
          pair with, or the whole library. */}
      {pickerOpen && session && (() => {
        // Pairing candidates come from the CURRENT tab's section so a superset
        // always stays within one tab (prevents grouped exercises drifting to
        // another section and vanishing). Members already in the group are shown
        // so the athlete can keep adding more.
        const sectionExs = sections[currentTab]?.exercises ?? [];
        const pairing = pickerIntent === "superset" && pickerFor !== null;
        const gid = pickerFor ? groupIdOf(pickerFor) : null;
        const memberNames = (gid ? (supersetGroups[gid] || []) : pickerFor ? [pickerFor] : [])
          .map((id) => session.exercises.find((e) => e.id === id)?.name)
          .filter((n): n is string => !!n);
        const candidates = sectionExs.filter((e) => e.id !== pickerFor && !groupIdOf(e.id));
        const q = librarySearch.trim().toLowerCase();
        const libResults = (library ?? []).filter((l) => !q || l.name.toLowerCase().includes(q)).slice(0, 40);
        // Pairing is only on offer when there's something to pair with.
        type PickerMode = typeof pickerMode;
        const modes: PickerMode[] = pairing ? ["suggested", "session", "library"] : ["suggested", "library"];
        const modeLabels: Record<PickerMode, string> = { suggested: "Suggested", session: "In this workout", library: "From library" };
        // A failed suggestion fetch falls back to the library rather than
        // showing a tab that can never fill.
        const mode: PickerMode =
          pickerMode === "suggested" && suggestFailed ? "library" : modes.includes(pickerMode) ? pickerMode : "library";
        const target = addTarget();
        const subtitle = pairing
          ? `${memberNames.join(" + ")}${memberNames.length < 2 ? " · add one or more below" : " · add more, or tap Done"}`
          : suggested?.outcome.label
            ? `Extending ${suggested.outcome.label.toLowerCase()}`
            : "More work on top of today's session";
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(59,52,44,0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 50 }} onClick={closePicker}>
            <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--color-bg-page)", borderRadius: "var(--radius-lg) var(--radius-lg) 0 0", padding: "18px 18px 24px", maxWidth: "640px", width: "100%", maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: "var(--shadow-md)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px", gap: "var(--space-2)" }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontFamily: "var(--font-display)", fontSize: "22px", fontWeight: 700, color: "var(--color-text-primary)", margin: 0 }}>{pairing ? "Build a superset" : "Add more work"}</h2>
                  <p style={{ ...meta, marginTop: "2px", textTransform: "none" }}>{subtitle}</p>
                </div>
                <button type="button" onClick={closePicker} aria-label="Close" style={{ background: "transparent", border: "none", fontSize: "20px", color: "var(--color-text-muted)", cursor: "pointer", lineHeight: 1, flexShrink: 0 }}>×</button>
              </div>
              <div style={{ display: "flex", gap: "6px", marginBottom: "12px" }}>
                {modes.map((m) => (
                  <button key={m} type="button" onClick={() => setPickerMode(m)} aria-pressed={mode === m}
                    style={{ flex: 1, padding: "10px", borderRadius: "var(--radius-sm)", border: mode === m ? "1.5px solid var(--color-brand-primary)" : "var(--border-default)", background: mode === m ? "var(--color-bg-surface)" : "var(--color-bg-page)", color: mode === m ? "var(--color-brand-primary)" : "var(--color-text-secondary)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", fontWeight: 600, cursor: "pointer", transition: "var(--transition-colors)" }}>
                    {modeLabels[m]}
                  </button>
                ))}
              </div>
              {error && <Notice tone="danger" style={{ marginBottom: "var(--gap-inline)" }}>{error}</Notice>}
              <div style={{ overflowY: "auto", flex: 1 }}>
                {mode === "suggested" ? (
                  !suggested ? (
                    <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-label-size)", padding: "var(--space-2) 2px" }}>Reading today&apos;s session…</p>
                  ) : suggested.suggestions.length === 0 ? (
                    <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-label-size)", padding: "var(--space-2) 2px" }}>Nothing left in the library that adds to this session — try the full list.</p>
                  ) : (
                    suggested.suggestions.map((s) => (
                      <button key={s.id} type="button" disabled={busyAdd} onClick={() => addFromLibrary(s, target)}
                        style={{ ...pickRow, alignItems: "flex-start", flexDirection: "column", gap: "3px" }}>
                        <span style={{ display: "flex", justifyContent: "space-between", width: "100%", gap: "var(--space-2)", alignItems: "baseline" }}>
                          <span style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-primary)", fontWeight: 600 }}>{s.name}</span>
                          <span style={{ fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-link)", fontWeight: 600, flexShrink: 0 }}>{busyAdd ? "…" : "Add →"}</span>
                        </span>
                        <span style={{ ...micro, textTransform: "none", color: "var(--color-text-secondary)" }}>{s.reason}</span>
                        <span style={{ ...micro, color: "var(--color-text-muted)" }}>{s.sets} × {s.durationSeconds ? formatDuration(s.durationSeconds) : s.reps} · {s.equipmentLabel}</span>
                      </button>
                    ))
                  )
                ) : mode === "session" ? (
                  candidates.length === 0 ? (
                    <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-label-size)", padding: "var(--space-2) 2px" }}>No other exercises in this section to pair with — try adding one from the library.</p>
                  ) : (
                    candidates.map((e) => (
                      <button key={e.id} type="button" onClick={() => pickerFor && makeSuperset(pickerFor, e.id)} style={pickRow}>
                        <span style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-primary)" }}>{e.name}</span>
                        <span style={{ fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-link)", fontWeight: 600 }}>Pair →</span>
                      </button>
                    ))
                  )
                ) : (
                  <>
                    <input value={librarySearch} onChange={(e) => setLibrarySearch(e.target.value)} placeholder="Search the library…" autoFocus aria-label="Search the library"
                      style={{ width: "100%", padding: "12px 14px", border: "var(--border-default)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-body)", fontSize: "15px", color: "var(--color-text-primary)", background: "var(--color-bg-page)", boxSizing: "border-box", marginBottom: "var(--space-2)", outline: "none" }} />
                    {library === null ? (
                      <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-label-size)", padding: "var(--space-2) 2px" }}>Loading library…</p>
                    ) : (
                      libResults.map((l) => (
                        <button key={l.id} type="button" disabled={busyAdd} onClick={() => addFromLibrary(l, target)} style={pickRow}>
                          <span style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-primary)" }}>{l.name}<span style={{ color: "var(--color-text-muted)", fontSize: "var(--text-eyebrow-size)" }}>{l.muscleGroup ? ` · ${l.muscleGroup}` : ""}</span></span>
                          <span style={{ fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-link)", fontWeight: 600 }}>{busyAdd ? "…" : "Add →"}</span>
                        </button>
                      ))
                    )}
                  </>
                )}
              </div>
              <Button variant="primary" fullWidth onClick={closePicker} style={{ marginTop: "12px" }}>
                {memberNames.length >= 2 ? "Done" : "Close"}
              </Button>
            </div>
          </div>
        );
      })()}

      {/* Rest timer banner */}
      {rest && !showFeedback && (
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "var(--color-bg-inverse)", color: "var(--color-text-inverse)", padding: compact ? "var(--space-2) var(--space-4)" : "14px var(--space-4)", boxShadow: "var(--shadow-md)", zIndex: 20 }}>
          {/* Sideways the bar is a single line: the label sits beside the clock
              instead of over it, which is a whole row of a 340px page. */}
          <div style={{ maxWidth: compact ? "820px" : "640px", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <div style={compact ? { display: "flex", alignItems: "baseline", gap: "var(--space-2)" } : undefined}>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-inverse-muted)" }}>REST</div>
              <div style={{ fontFamily: "var(--font-display)", fontSize: compact ? "26px" : "32px", fontWeight: 700, fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{formatTime(rest.remaining)}</div>
            </div>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <button type="button" onClick={() => adjustRest(-15)} style={restBtn(compact)}>−15s</button>
              <button type="button" onClick={() => adjustRest(15)} style={restBtn(compact)}>+15s</button>
              <button type="button" onClick={() => setRest(null)} style={{ ...restBtn(compact), background: "var(--color-brand-primary)", border: "1px solid var(--color-brand-primary)", color: "var(--color-text-on-primary)" }}>Skip</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}




const scrim = (z: number): React.CSSProperties => ({
  position: "fixed", inset: 0, background: "rgba(59,52,44,0.45)",
  display: "flex", alignItems: "center", justifyContent: "center",
  zIndex: z, padding: "var(--gap-section)",
});
const modalTitle: React.CSSProperties = { fontFamily: "var(--font-display)", fontSize: "22px", fontWeight: 700, color: "var(--color-text-primary)", marginBottom: "var(--space-2)" };
const modalBody: React.CSSProperties = { color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)", lineHeight: 1.6 };

const stepBtn: React.CSSProperties = { background: "var(--color-bg-page)", border: "var(--border-default)", borderRadius: "6px", color: "var(--color-text-secondary)", width: "26px", height: "26px", fontSize: "14px", lineHeight: 1, cursor: "pointer", padding: 0, transition: "var(--transition-colors)" };
// Rest-bar controls. Sideways they lose the vertical padding rather than the
// hit area — the bar shortens, the buttons stay thumb-sized.
const restBtn = (compact: boolean): React.CSSProperties => ({ background: "transparent", border: "1.5px solid var(--color-wash-inverse)", borderRadius: "var(--radius-md)", color: "var(--color-text-inverse)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", fontWeight: 600, padding: compact ? "7px 14px" : "10px 14px", cursor: "pointer", transition: "var(--transition-colors)" });
const addBtn: React.CSSProperties = { background: "var(--color-bg-page)", border: "var(--border-default)", borderRadius: "var(--radius-md)", color: "var(--color-text-secondary)", fontFamily: "var(--font-body)", fontSize: "var(--text-eyebrow-size)", fontWeight: 600, padding: "9px 14px", cursor: "pointer", transition: "var(--transition-colors)" };

const videoPill: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: "6px", background: "var(--color-brand-primary)", color: "var(--color-text-on-primary)", borderRadius: "var(--radius-full)", padding: "6px 14px", fontFamily: "var(--font-body)", fontSize: "var(--text-eyebrow-size)", fontWeight: 600, textDecoration: "none", boxShadow: "var(--shadow-press)" };
const howtoPill: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: "6px", background: "transparent", border: "1px solid var(--color-border-strong)", borderRadius: "var(--radius-full)", padding: "6px 14px", fontFamily: "var(--font-body)", fontSize: "var(--text-eyebrow-size)", fontWeight: 600, color: "var(--color-brand-secondary)", cursor: "pointer", transition: "var(--transition-colors)" };
const pickRow: React.CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "left", background: "var(--color-bg-surface)", border: "none", borderRadius: "var(--radius-sm)", padding: "12px 14px", marginBottom: "6px", cursor: "pointer", transition: "var(--transition-colors)" };
const removeBtn: React.CSSProperties = { background: "transparent", border: "1px solid var(--color-status-danger)", borderRadius: "6px", color: "var(--color-status-danger)", fontFamily: "var(--font-body)", fontSize: "var(--text-meta-size)", fontWeight: 600, padding: "4px 10px", cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap" };
function completeBtn(done: boolean): React.CSSProperties {
  return { flex: "1 1 auto", minWidth: "160px", padding: "11px", borderRadius: "var(--radius-md)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", fontWeight: 600, cursor: "pointer", border: "1px solid var(--color-status-success)", background: done ? "var(--color-status-success)" : "var(--color-status-success-wash)", color: done ? "var(--color-status-success-on)" : "var(--color-status-success)", transition: "var(--transition-colors)" };
}

export default function LogWorkoutPage() {
  return <Suspense><LogWorkoutInner /></Suspense>;
}
