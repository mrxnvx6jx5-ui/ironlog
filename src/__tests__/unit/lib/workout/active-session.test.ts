import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACTIVE_SESSION_KEY,
  ACTIVE_SESSION_VERSION,
  ACTIVE_SESSION_WINDOW_MS,
  CLOCK_GAP_GRACE_MS,
  clearActiveSession,
  parseActiveSession,
  readActiveSession,
  resumeElapsedSeconds,
  writeActiveSession,
  type ActiveSession,
} from "@/lib/workout/active-session";
import { PROGRESS_VERSION, type ProgressSnapshot } from "@/lib/workout/progress";

/**
 * The device-local copy of a session in progress.
 *
 * What matters here is what gets refused. This record is poured straight back
 * into a live workout without asking, so anything ambiguous — another session,
 * another snapshot version, a record from yesterday — has to come back as "no
 * record" rather than as a best guess. The clock rule is the other half: a
 * reload should be invisible, and an hour away from the page should not be
 * logged as an hour of training.
 */

const NOW = 1_700_000_000_000;

const snapshot = (over: Partial<ProgressSnapshot> = {}): ProgressSnapshot => ({
  version: PROGRESS_VERSION,
  sets: { a: [{ reps: "8", load: "60", done: true, warmup: false }] },
  roundsBySection: {},
  roundEx: {},
  sectionDone: {},
  addedIds: [],
  supersetGroups: {},
  ...over,
});

const record = (over: Partial<ActiveSession> = {}): ActiveSession => ({
  version: ACTIVE_SESSION_VERSION,
  sessionId: "s1",
  state: snapshot(),
  durationSeconds: 600,
  paused: false,
  activeTab: 1,
  savedAt: NOW,
  ...over,
});

const stored = (over: Partial<ActiveSession> = {}) => JSON.stringify(record(over));

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("parseActiveSession", () => {
  it("returns the record when it is this session's and current", () => {
    const parsed = parseActiveSession(stored(), "s1", NOW + 2000);
    expect(parsed).not.toBeNull();
    expect(parsed?.durationSeconds).toBe(600);
    expect(parsed?.activeTab).toBe(1);
    expect(parsed?.state.sets.a[0].reps).toBe("8");
  });

  it("ignores a record belonging to another session", () => {
    expect(parseActiveSession(stored({ sessionId: "other" }), "s1", NOW)).toBeNull();
  });

  it("ignores a record written by an older logger", () => {
    expect(parseActiveSession(stored({ version: ACTIVE_SESSION_VERSION - 1 }), "s1", NOW)).toBeNull();
  });

  it("ignores a snapshot whose shape we no longer understand", () => {
    const old = stored({ state: { ...snapshot(), version: PROGRESS_VERSION - 1 } });
    expect(parseActiveSession(old, "s1", NOW)).toBeNull();
  });

  it("ignores a record older than the resume window — that's another day's session", () => {
    expect(parseActiveSession(stored(), "s1", NOW + ACTIVE_SESSION_WINDOW_MS + 1)).toBeNull();
    expect(parseActiveSession(stored(), "s1", NOW + ACTIVE_SESSION_WINDOW_MS - 1)).not.toBeNull();
  });

  it("keeps a record the device's clock says is from the future", () => {
    // Travel, or an NTP correction. Not a reason to throw a session away.
    expect(parseActiveSession(stored(), "s1", NOW - 60_000)).not.toBeNull();
  });

  it("returns null for nothing stored, or for something that isn't a record", () => {
    expect(parseActiveSession(null, "s1", NOW)).toBeNull();
    expect(parseActiveSession("not json", "s1", NOW)).toBeNull();
    expect(parseActiveSession('"a string"', "s1", NOW)).toBeNull();
    expect(parseActiveSession(stored({ savedAt: "soon" as unknown as number }), "s1", NOW)).toBeNull();
  });

  it("falls back to sane numbers rather than restoring nonsense", () => {
    const parsed = parseActiveSession(
      stored({ durationSeconds: -5, activeTab: Number.NaN }),
      "s1",
      NOW,
    );
    expect(parsed?.durationSeconds).toBe(0);
    expect(parsed?.activeTab).toBe(0);
  });
});

describe("writeActiveSession / readActiveSession", () => {
  it("round-trips the live session", () => {
    writeActiveSession(
      { sessionId: "s1", state: snapshot(), durationSeconds: 42, paused: true, activeTab: 2 },
      NOW,
    );
    const back = readActiveSession("s1", NOW + 500);
    expect(back?.durationSeconds).toBe(42);
    expect(back?.paused).toBe(true);
    expect(back?.activeTab).toBe(2);
    expect(back?.savedAt).toBe(NOW);
  });

  it("keeps one record — starting another workout replaces it", () => {
    writeActiveSession({ sessionId: "s1", state: snapshot(), durationSeconds: 10, paused: false, activeTab: 0 }, NOW);
    writeActiveSession({ sessionId: "s2", state: snapshot(), durationSeconds: 5, paused: false, activeTab: 0 }, NOW);
    expect(readActiveSession("s1", NOW)).toBeNull();
    expect(readActiveSession("s2", NOW)?.durationSeconds).toBe(5);
  });

  it("survives storage being unavailable, in both directions", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError: storage disabled");
    });
    expect(() =>
      writeActiveSession({ sessionId: "s1", state: snapshot(), durationSeconds: 1, paused: false, activeTab: 0 }),
    ).not.toThrow();
    expect(readActiveSession("s1")).toBeNull();
  });
});

describe("clearActiveSession", () => {
  it("drops the record once the workout is logged", () => {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, stored());
    clearActiveSession("s1");
    expect(window.localStorage.getItem(ACTIVE_SESSION_KEY)).toBeNull();
  });

  it("leaves another session's record alone", () => {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, stored({ sessionId: "other" }));
    clearActiveSession("s1");
    expect(window.localStorage.getItem(ACTIVE_SESSION_KEY)).not.toBeNull();
  });

  it("clears unconditionally when no session is named", () => {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, stored({ sessionId: "other" }));
    clearActiveSession();
    expect(window.localStorage.getItem(ACTIVE_SESSION_KEY)).toBeNull();
  });

  it("survives storage being unavailable", () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("SecurityError: storage disabled");
    });
    expect(() => clearActiveSession()).not.toThrow();
  });
});

describe("resumeElapsedSeconds", () => {
  it("counts a reload's gap — the athlete never stopped", () => {
    expect(resumeElapsedSeconds(record({ durationSeconds: 600 }), NOW + 3_000)).toBe(603);
  });

  it("caps the gap, so time away from the page isn't logged as training", () => {
    const hourLater = NOW + 60 * 60 * 1000;
    expect(resumeElapsedSeconds(record({ durationSeconds: 600 }), hourLater))
      .toBe(600 + CLOCK_GAP_GRACE_MS / 1000);
  });

  it("brings a paused session back at the reading it stopped at", () => {
    expect(resumeElapsedSeconds(record({ durationSeconds: 600, paused: true }), NOW + 60_000)).toBe(600);
  });

  it("never runs the clock backwards on a device whose time moved", () => {
    expect(resumeElapsedSeconds(record({ durationSeconds: 600 }), NOW - 10_000)).toBe(600);
  });
});
