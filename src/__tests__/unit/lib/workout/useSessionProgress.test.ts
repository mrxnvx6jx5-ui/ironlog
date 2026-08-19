import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSessionProgress, type SnapshotPayload } from "@/lib/workout/useSessionProgress";
import { PROGRESS_VERSION } from "@/lib/workout/progress";

/**
 * The checkpoint loop. What's being pinned down is that it writes when work is
 * completed and not otherwise, that concurrent checkpoints can't land out of
 * order, and that discarding a draft can't be beaten by a save still in flight
 * — that last one would offer the athlete a resume of a workout they've already
 * logged as history.
 */

const SESSION = "session-1";
const EX = "11111111-1111-4111-8111-111111111111";

const payload = (): SnapshotPayload => ({
  state: {
    version: PROGRESS_VERSION,
    sets: { [EX]: [{ reps: "8", load: "60", done: true, warmup: false }] },
    roundsBySection: {},
    roundEx: {},
    sectionDone: {},
    addedIds: [],
    supersetGroups: {},
  },
  durationSeconds: 120,
});

const snapshotRef = { current: payload as (() => SnapshotPayload) | null };

/** A fetch mock whose responses are released by hand, so races are reproducible. */
function deferredFetch() {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const releases: Array<(ok: boolean) => void> = [];
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
    });
    return new Promise<Response>((resolve) => {
      releases.push((ok) => resolve({ ok, json: async () => ({}) } as Response));
    });
  });
  return {
    calls,
    fetchMock,
    /** Release the oldest outstanding request. */
    release: async (ok = true) => {
      const next = releases.shift();
      next?.(ok);
      await act(async () => { await Promise.resolve(); });
    },
    outstanding: () => releases.length,
  };
}

/**
 * jsdom's `navigator` is a getter on window, so it can't be replaced wholesale
 * — the property is defined onto the real object instead.
 */
function stubBeacon() {
  const beacon = vi.fn((_url: string, _body?: BodyInit | null) => true);
  Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true, writable: true });
  return beacon;
}

const hide = (state: "hidden" | "visible") =>
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);

let f: ReturnType<typeof deferredFetch>;

beforeEach(() => {
  f = deferredFetch();
  vi.stubGlobal("fetch", f.fetchMock);
  snapshotRef.current = payload;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "sendBeacon");
});

const render = (signature: string, enabled = true) =>
  renderHook(
    (props: { signature: string; enabled: boolean }) =>
      useSessionProgress({ sessionId: SESSION, enabled: props.enabled, signature: props.signature, snapshotRef }),
    { initialProps: { signature, enabled } },
  );

describe("useSessionProgress", () => {
  it("writes nothing before anything is completed", () => {
    render("||");
    expect(f.calls).toHaveLength(0);
  });

  it("writes nothing while the session hasn't started", () => {
    render(`${EX}||`, false);
    expect(f.calls).toHaveLength(0);
  });

  it("PUTs the snapshot when an exercise completes", async () => {
    render(`${EX}||`);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]).toMatchObject({
      url: `/api/sessions/${SESSION}/progress`,
      method: "PUT",
      body: { durationSeconds: 120, state: { version: PROGRESS_VERSION } },
    });
    await f.release();
  });

  it("reports the save as it happens", async () => {
    const { result } = render(`${EX}||`);
    expect(result.current.saveState).toBe("saving");
    await f.release();
    expect(result.current.saveState).toBe("saved");
  });

  it("does not write again while the completed work is unchanged", async () => {
    const { rerender } = render(`${EX}||`);
    await f.release();
    rerender({ signature: `${EX}||`, enabled: true });
    expect(f.calls).toHaveLength(1);
  });

  it("writes again when the next thing completes", async () => {
    const { rerender } = render(`${EX}||`);
    await f.release();
    rerender({ signature: `${EX}|main|`, enabled: true });
    expect(f.calls).toHaveLength(2);
    await f.release();
  });

  it("coalesces a checkpoint raised while one is in flight, instead of racing it", async () => {
    const { rerender } = render(`${EX}||`);
    expect(f.calls).toHaveLength(1); // in flight, not yet released

    rerender({ signature: `${EX}|main|`, enabled: true });
    rerender({ signature: `${EX},b|main|`, enabled: true });
    // Both landed while the first was outstanding — still only one request out.
    expect(f.calls).toHaveLength(1);

    await f.release();
    // The queued work then goes as a single write carrying the latest snapshot.
    expect(f.calls).toHaveLength(2);
    await f.release();
    expect(f.calls).toHaveLength(2);
  });

  it("surfaces a failed save and retries at the next completion", async () => {
    const { result, rerender } = render(`${EX}||`);
    await f.release(false);
    expect(result.current.saveState).toBe("error");

    rerender({ signature: `${EX}|main|`, enabled: true });
    expect(f.calls).toHaveLength(2);
    await f.release();
    expect(result.current.saveState).toBe("saved");
  });

  it("does not throw into the workout when the network is gone", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    const { result } = render(`${EX}||`);
    await act(async () => { await Promise.resolve(); });
    expect(result.current.saveState).toBe("error");
  });

  it("lets an in-flight save land before deleting, so it can't resurrect the draft", async () => {
    const { result, rerender } = render(`${EX}||`);
    expect(f.calls).toHaveLength(1); // checkpoint in flight

    // What submitting the workout does: the logger stops, then drops the draft.
    rerender({ signature: `${EX}||`, enabled: false });

    let cleared = false;
    const done = result.current.clear().then(() => { cleared = true; });
    await act(async () => { await Promise.resolve(); });

    // Still waiting on the checkpoint — no DELETE has gone out yet.
    expect(cleared).toBe(false);
    expect(f.calls.map((c) => c.method)).toEqual(["PUT"]);

    await f.release(); // the checkpoint lands
    await f.release(); // …and only then the DELETE
    await done;
    expect(f.calls.map((c) => c.method)).toEqual(["PUT", "DELETE"]);
  });

  it("checkpoints the session again after a draft is discarded to start over", async () => {
    const { result, rerender } = render(`${EX}||`);
    await f.release();

    // Starting over: the draft is discarded from the start splash, before the
    // new attempt is under way.
    rerender({ signature: "||", enabled: false });
    const done = result.current.clear();
    await act(async () => { await Promise.resolve(); }); // let clear reach the DELETE
    await f.release();
    await done;
    expect(result.current.saveState).toBe("idle");

    // The very same completion must be written again on the new attempt, even
    // though the signature is identical to the discarded draft's.
    rerender({ signature: `${EX}||`, enabled: true });
    expect(f.calls.map((c) => c.method)).toEqual(["PUT", "DELETE", "PUT"]);
    await f.release();
  });

  it("flushes over sendBeacon when the tab is hidden — a normal fetch dies with the page", async () => {
    const beacon = stubBeacon();
    render(`${EX}||`);
    await f.release();

    hide("hidden");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });

    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon.mock.calls[0][0]).toBe(`/api/sessions/${SESSION}/progress`);
  });

  it("flushes on pagehide too, which is the path the bfcache takes", async () => {
    const beacon = stubBeacon();
    render(`${EX}||`);
    await f.release();

    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it("does not beacon while the tab is merely visible", async () => {
    const beacon = stubBeacon();
    render(`${EX}||`);
    await f.release();

    hide("visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(beacon).not.toHaveBeenCalled();
  });
});
