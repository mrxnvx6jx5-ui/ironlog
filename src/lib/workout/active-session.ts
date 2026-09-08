/**
 * The session you are in the middle of, mirrored to the device it's on.
 *
 * The server-side draft (lib/workout/progress + /api/sessions/[id]/progress) is
 * written at completion points — the end of an exercise, the end of a section.
 * That is the right cadence for a round trip, but it leaves two gaps that only
 * show up when a page is reloaded:
 *
 * - Everything since the last completion is gone. Reps typed into three sets
 *   and two of them ticked is real work, and none of it completes an exercise,
 *   so none of it has been checkpointed.
 * - The session itself ends. `started`, the duration clock and the section you
 *   were on live only in React state, so a reload drops the athlete back to the
 *   start splash with the clock at zero — mid-workout, holding a phone that has
 *   just decided they haven't begun.
 *
 * So the live session is also mirrored here, to localStorage, after every
 * render. It is synchronous, it survives a reload, a crash and a flat battery,
 * and it costs nothing when the network is gone. The server draft still runs
 * exactly as before — it is what carries a session between devices, and what
 * this can't be: storage is per-device, per-browser, and easily cleared.
 *
 * Nothing here reads or writes training history. This is a resume buffer for an
 * unfinished session and it is deleted the moment the workout is logged.
 */

import { PROGRESS_VERSION, type ProgressSnapshot } from "@/lib/workout/progress";

export const ACTIVE_SESSION_KEY = "ironlog:active-session";

/** Bumped when the record's own shape changes; older records are ignored. */
export const ACTIVE_SESSION_VERSION = 1;

/**
 * How long a mirrored session stays resumable-without-asking.
 *
 * Inside the window a record means "this athlete is training right now and the
 * page went away", so it is picked straight back up. Outside it, the record is
 * a session from another day: the athlete is asked before anything is restored,
 * which is what the server draft's resume prompt has always done.
 */
export const ACTIVE_SESSION_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * How much of the gap between the last mirror and the resume counts as
 * training time.
 *
 * The record is refreshed roughly once a second while a session runs, so a
 * reload's gap is a second or two and should simply be part of the session —
 * subtracting it would make the clock drift backwards every refresh. A gap
 * longer than this is the athlete having been away from the page, which is not
 * time under the bar, so it is not added to the clock.
 */
export const CLOCK_GAP_GRACE_MS = 60_000;

export type ActiveSession = {
  version: number;
  /** The session this record belongs to — a record for any other is ignored. */
  sessionId: string;
  /** The logged work, in exactly the shape the server draft stores. */
  state: ProgressSnapshot;
  /** The session clock at the moment of the write. */
  durationSeconds: number;
  /** Whether the clock was stopped, so a resume doesn't restart it. */
  paused: boolean;
  /** The section tab on screen, so a resume lands where the athlete was. */
  activeTab: number;
  savedAt: number;
};

/** What a caller supplies; the version and the timestamp are ours to set. */
export type ActiveSessionInput = Omit<ActiveSession, "version" | "savedAt">;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

/**
 * Read a stored record back, or null if there isn't one worth using.
 *
 * Split from storage so the rules — whose session it is, how old it is, whether
 * we still understand the snapshot inside it — are testable on their own.
 * Anything that fails a check is treated as absent rather than repaired: a
 * half-understood draft restored into a workout is worse than a fresh start.
 */
export function parseActiveSession(
  raw: string | null,
  sessionId: string,
  now: number = Date.now(),
): ActiveSession | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.version !== ACTIVE_SESSION_VERSION) return null;
  if (parsed.sessionId !== sessionId) return null;

  const state = parsed.state;
  // A snapshot from an older logger is left alone for the same reason the API
  // refuses to hand one back: we would be guessing at a shape we changed.
  if (!isRecord(state) || state.version !== PROGRESS_VERSION) return null;

  const savedAt = parsed.savedAt;
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null;
  // A negative age is a clock that moved (travel, NTP); treat it as current
  // rather than throwing the session away over the device's timekeeping.
  if (now - savedAt > ACTIVE_SESSION_WINDOW_MS) return null;

  const durationSeconds = typeof parsed.durationSeconds === "number" && Number.isFinite(parsed.durationSeconds)
    ? Math.max(0, Math.floor(parsed.durationSeconds))
    : 0;
  const activeTab = typeof parsed.activeTab === "number" && Number.isFinite(parsed.activeTab)
    ? Math.max(0, Math.floor(parsed.activeTab))
    : 0;

  return {
    version: ACTIVE_SESSION_VERSION,
    sessionId,
    state: state as unknown as ProgressSnapshot,
    durationSeconds,
    paused: parsed.paused === true,
    activeTab,
    savedAt,
  };
}

/** The mirrored session for this session id, if this device has one. */
export function readActiveSession(sessionId: string, now: number = Date.now()): ActiveSession | null {
  try {
    return parseActiveSession(window.localStorage.getItem(ACTIVE_SESSION_KEY), sessionId, now);
  } catch {
    // Private mode, or storage disabled. There is simply nothing to resume.
    return null;
  }
}

/**
 * Mirror the session as it stands.
 *
 * One record, not one per session: the athlete trains one session at a time, and
 * a key per session would accumulate drafts in storage that nothing ever comes
 * back for. Starting a different workout overwrites this one, which is correct —
 * the abandoned session is still on the server, and still offered as a resume.
 */
export function writeActiveSession(input: ActiveSessionInput, now: number = Date.now()): void {
  const record: ActiveSession = { ...input, version: ACTIVE_SESSION_VERSION, savedAt: now };
  try {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(record));
  } catch {
    // Storage full or unavailable. The server checkpoint is still running, so
    // this is a lost safety net rather than a lost session — and a failed
    // mirror must never interrupt someone mid-set.
  }
}

/**
 * Drop the mirror — the workout has been logged, or deliberately restarted.
 *
 * Passing the session id makes this a no-op when the stored record belongs to
 * some other session, so finishing one workout can't wipe another's resume.
 */
export function clearActiveSession(sessionId?: string): void {
  try {
    if (sessionId) {
      const raw = window.localStorage.getItem(ACTIVE_SESSION_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (isRecord(parsed) && parsed.sessionId !== sessionId) return;
    }
    window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Nothing to do: a record we can't remove is one that will expire, and it
    // is only ever a resume offer.
  }
}

/**
 * Where the session clock should pick up.
 *
 * A paused session comes back paused at exactly the reading it stopped at. A
 * running one gets the gap since the last mirror added, capped — see
 * CLOCK_GAP_GRACE_MS — so a reload is seamless and an hour away from the page
 * doesn't turn into an hour of training.
 */
export function resumeElapsedSeconds(record: ActiveSession, now: number = Date.now()): number {
  if (record.paused) return record.durationSeconds;
  const gap = Math.min(Math.max(0, now - record.savedAt), CLOCK_GAP_GRACE_MS);
  return record.durationSeconds + Math.floor(gap / 1000);
}
