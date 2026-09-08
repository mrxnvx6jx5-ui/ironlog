import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPACT_LANDSCAPE_QUERY, useCompactLandscape } from "@/lib/useCompactLandscape";

/**
 * The "phone held sideways" switch behind the timer layouts.
 *
 * jsdom has no matchMedia, which is also the honest shape of the server render:
 * the hook has to come back with the tall layout rather than throwing. The other
 * property worth pinning is that it keeps listening — turning the phone
 * mid-session has to re-lay-out the clock, not wait for a navigation.
 */

type Listener = () => void;

function stubMatchMedia(initial: boolean) {
  const listeners = new Set<Listener>();
  const query = {
    matches: initial,
    addEventListener: (_: string, fn: Listener) => { listeners.add(fn); },
    removeEventListener: (_: string, fn: Listener) => { listeners.delete(fn); },
  };
  const matchMedia = vi.fn(() => query);
  Object.defineProperty(window, "matchMedia", { value: matchMedia, configurable: true, writable: true });
  return {
    matchMedia,
    listeners,
    rotate(matches: boolean) {
      query.matches = matches;
      listeners.forEach((fn) => fn());
    },
  };
}

afterEach(() => {
  Reflect.deleteProperty(window, "matchMedia");
  vi.restoreAllMocks();
});

describe("useCompactLandscape", () => {
  it("stays on the tall layout where matchMedia doesn't exist", () => {
    const { result } = renderHook(() => useCompactLandscape());
    expect(result.current).toBe(false);
  });

  it("matches the sideways-phone query after mount", () => {
    const mq = stubMatchMedia(true);
    const { result } = renderHook(() => useCompactLandscape());
    expect(mq.matchMedia).toHaveBeenCalledWith(COMPACT_LANDSCAPE_QUERY);
    expect(result.current).toBe(true);
  });

  it("follows the phone being turned, both ways", () => {
    const mq = stubMatchMedia(false);
    const { result } = renderHook(() => useCompactLandscape());
    expect(result.current).toBe(false);
    act(() => mq.rotate(true));
    expect(result.current).toBe(true);
    act(() => mq.rotate(false));
    expect(result.current).toBe(false);
  });

  it("stops listening when the screen goes away", () => {
    const mq = stubMatchMedia(true);
    const { unmount } = renderHook(() => useCompactLandscape());
    expect(mq.listeners.size).toBe(1);
    unmount();
    expect(mq.listeners.size).toBe(0);
  });
});
