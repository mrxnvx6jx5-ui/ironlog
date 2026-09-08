import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LogWorkoutPage from "@/app/(dashboard)/log/page";
import {
  ACTIVE_SESSION_KEY, ACTIVE_SESSION_VERSION, parseActiveSession,
} from "@/lib/workout/active-session";
import { PROGRESS_VERSION } from "@/lib/workout/progress";

/**
 * What a refresh costs the athlete.
 *
 * This is the behaviour the whole device mirror exists for, and it can only be
 * asserted at the page: that a reload mid-workout comes back *in* the workout —
 * clock running, sets as they were — rather than on the start splash, and that
 * work which hasn't completed an exercise (so has never been checkpointed to
 * the server) is part of what survives.
 */

const push = vi.fn();
// Stable identities, as the real hooks give: a fresh router object per render
// would restart the logger's fetch-on-mount effect every time it re-rendered.
const router = { push };
const params = new URLSearchParams("sessionId=s1");
vi.mock("next/navigation", () => ({
  useSearchParams: () => params,
  useRouter: () => router,
}));
vi.mock("@/lib/sound", () => ({
  primeAudio: vi.fn(), playRestEnd: vi.fn(), playRestStart: vi.fn(), playRoundEnd: vi.fn(),
}));
vi.mock("@/lib/useWakeLock", () => ({ useWakeLock: vi.fn() }));

const EXERCISE = {
  id: "ex1", name: "Back Squat", role: "core", sectionId: null, sets: 2, warmupSets: 0,
  reps: "8", loadTarget: 100, restSeconds: 90, supersetGroup: null, library: null,
};
const SESSION = { id: "s1", name: "Lower A", exercises: [EXERCISE] };

/** The four calls the logger makes on mount, keyed loosely by path. */
function stubApi({ draft = null }: { draft?: unknown } = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    const body = url.includes("/progress") ? { progress: draft }
      : url.includes("/last-sets") ? { lastByExercise: {} }
      : url.includes("/api/onboarding") ? { preferences: null }
      : SESSION;
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const mirrored = (over: Record<string, unknown> = {}) => JSON.stringify({
  version: ACTIVE_SESSION_VERSION,
  sessionId: "s1",
  state: {
    version: PROGRESS_VERSION,
    // Set 1 ticked, set 2 typed but not ticked: neither completes the exercise,
    // so the server has never seen either of them.
    sets: { ex1: [
      { reps: "8", load: "100", done: true, warmup: false },
      { reps: "6", load: "105", done: false, warmup: false },
    ] },
    roundsBySection: {}, roundEx: {}, sectionDone: {}, addedIds: [], supersetGroups: {},
  },
  durationSeconds: 754,
  paused: false,
  activeTab: 0,
  savedAt: Date.now(),
  ...over,
});

beforeEach(() => {
  window.localStorage.clear();
  push.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("reloading mid-session", () => {
  it("comes back inside the workout, not on the start splash", async () => {
    stubApi();
    window.localStorage.setItem(ACTIVE_SESSION_KEY, mirrored());
    render(<LogWorkoutPage />);

    // Straight into the logging view: "End workout" only exists once a session
    // is underway, and the start splash is nowhere.
    expect(await screen.findByRole("button", { name: "End workout" })).toBeInTheDocument();
    expect(screen.queryByText("Start session")).not.toBeInTheDocument();
    // …and the clock is still where it was: 754s = 12:34.
    expect(screen.getByTitle("Session time")).toHaveTextContent("12:34");
    expect(screen.getByText(/PICKED UP WHERE YOU LEFT OFF/)).toBeInTheDocument();
  });

  it("keeps work that never completed an exercise, so was never checkpointed", async () => {
    stubApi();
    window.localStorage.setItem(ACTIVE_SESSION_KEY, mirrored());
    render(<LogWorkoutPage />);

    // Set 2's edits survive even though the exercise is unfinished.
    expect(await screen.findByLabelText("Reps, set 2")).toHaveValue("6");
    expect(screen.getByLabelText("Load, set 2")).toHaveValue("105");
    // And set 1 comes back ticked.
    expect(screen.getByLabelText("Mark set 1 done")).toHaveAttribute("aria-pressed", "true");
  });

  it("ignores a mirror belonging to a different session", async () => {
    stubApi();
    window.localStorage.setItem(ACTIVE_SESSION_KEY, mirrored({ sessionId: "someone-elses" }));
    render(<LogWorkoutPage />);
    await waitFor(() => expect(screen.getByText("Start session")).toBeInTheDocument());
  });

  it("still asks before restoring a draft that came from the server", async () => {
    // No mirror on this device — a session interrupted elsewhere, or on another
    // day. That one is offered, not applied.
    stubApi({
      draft: {
        state: {
          version: PROGRESS_VERSION,
          sets: { ex1: [{ reps: "8", load: "100", done: true, warmup: false }] },
          roundsBySection: {}, roundEx: {}, sectionDone: {}, addedIds: [], supersetGroups: {},
        },
        durationSeconds: 300,
        updatedAt: new Date().toISOString(),
      },
    });
    render(<LogWorkoutPage />);
    await waitFor(() => expect(screen.getByText("Resume session")).toBeInTheDocument());
    expect(screen.getByText("Start over")).toBeInTheDocument();
  });
});

describe("mirroring while training", () => {
  it("writes every edit, not just the completions the server sees", async () => {
    stubApi();
    render(<LogWorkoutPage />);
    const start = await screen.findByText("Start session");

    // Fake timers only from here: the mount fetches settle on real ones.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(start);
    // The 5-second get-ready countdown.
    for (let i = 0; i < 6; i++) act(() => { vi.advanceTimersByTime(1000); });

    const reps = screen.getByLabelText("Reps, set 1");
    fireEvent.change(reps, { target: { value: "12" } });

    const record = parseActiveSession(window.localStorage.getItem(ACTIVE_SESSION_KEY), "s1");
    expect(record?.state.sets.ex1[0].reps).toBe("12");
    // Nothing has been ticked, so this edit exists nowhere else.
    expect(record?.state.sets.ex1[0].done).toBe(false);
  });
});
