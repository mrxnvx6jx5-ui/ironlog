"use client";

import { useEffect, useRef } from "react";

/**
 * Hold a screen wake lock while `active` is true, so the phone doesn't sleep
 * mid-session and interrupt the timers.
 *
 * The browser drops the lock whenever the page is hidden (tab switch, screen
 * manually locked), and does NOT hand it back on return — so we re-request it
 * on every visibilitychange while still active.
 *
 * Screen Wake Lock is unsupported on iOS < 16.4 and in some in-app browsers;
 * there we quietly do nothing rather than fall back to hacks (a hidden looping
 * video keeps the screen awake but also burns battery and blocks audio).
 */
export function useWakeLock(active: boolean): void {
  const lockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active) return;
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let cancelled = false;

    const acquire = async () => {
      if (cancelled || lockRef.current || document.visibilityState !== "visible") return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) { lock.release().catch(() => {}); return; }
        lockRef.current = lock;
        // Fires when the system revokes it (page hidden, low battery, ...).
        lock.addEventListener("release", () => {
          if (lockRef.current === lock) lockRef.current = null;
        });
      } catch {
        // Denied (e.g. battery saver) — the session still runs, just unlocked.
      }
    };

    const onVisibility = () => { if (document.visibilityState === "visible") void acquire(); };

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      lockRef.current?.release().catch(() => {});
      lockRef.current = null;
    };
  }, [active]);
}
