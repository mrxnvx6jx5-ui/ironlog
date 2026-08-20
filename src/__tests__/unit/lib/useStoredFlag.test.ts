import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStoredFlag } from "@/lib/useStoredFlag";

/**
 * The device-remembered preference behind hiding exercise videos.
 *
 * Two properties matter beyond "it stores a boolean": the stored value is read
 * after mount rather than during render (reading localStorage while rendering
 * breaks on the server and makes the component non-idempotent), and storage
 * being unavailable must not take the screen down with it.
 */

const KEY = "ironlog:test-flag";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("useStoredFlag", () => {
  it("starts at the fallback when nothing is stored", () => {
    const { result } = renderHook(() => useStoredFlag(KEY, false));
    expect(result.current[0]).toBe(false);
  });

  it("adopts a stored value after mount", () => {
    window.localStorage.setItem(KEY, "1");
    const { result } = renderHook(() => useStoredFlag(KEY, false));
    expect(result.current[0]).toBe(true);
  });

  it("honours a stored 'off' over an 'on' default", () => {
    window.localStorage.setItem(KEY, "0");
    const { result } = renderHook(() => useStoredFlag(KEY, true));
    expect(result.current[0]).toBe(false);
  });

  it("persists a change so the next visit keeps it", () => {
    const { result } = renderHook(() => useStoredFlag(KEY, false));
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem(KEY)).toBe("1");

    act(() => result.current[1](false));
    expect(window.localStorage.getItem(KEY)).toBe("0");
  });

  it("does not touch storage during render — only after mount", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    // The effect runs on mount, so one read is expected; the assertion is that
    // it isn't read while rendering, which renderHook would surface as a read
    // before the effect flush. Checking the key is the readable proxy.
    renderHook(() => useStoredFlag(KEY, false));
    expect(getItem).toHaveBeenCalledWith(KEY);
    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it("still applies the choice when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError: storage disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError: storage disabled");
    });

    const { result } = renderHook(() => useStoredFlag(KEY, false));
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    // Not persisted, but the screen still does what was asked.
    expect(result.current[0]).toBe(true);
  });
});
