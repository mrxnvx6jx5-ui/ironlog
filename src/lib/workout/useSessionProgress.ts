"use client";
import { useEffect, useRef, useState } from "react";
import { isEmptySignature, type ProgressSnapshot } from "@/lib/workout/progress";

/**
 * Checkpoints the in-flight workout to the database.
 *
 * The logger passes a `signature` that changes exactly when an exercise or a
 * section is completed (see progress.ts). Whenever it changes, this saves.
 * Between completions it does nothing — typing a rep count you haven't ticked
 * isn't worth a round trip, and the value at risk only becomes real once the
 * set is logged.
 *
 * Three details matter more than they look:
 *
 * - Saves are serialised, not concurrent. Two checkpoints racing on the same
 *   upsert row can land out of order and resurrect the earlier state, so a save
 *   fired while one is in flight is queued and coalesced to the latest snapshot.
 * - The flush on hide goes through `sendBeacon`, the only request that survives
 *   the tab actually closing. A normal fetch is cancelled with the page.
 * - A failed save is reported but never throws into the workout. Losing the
 *   network mid-session must not stop the athlete logging sets; the next
 *   completion retries, and the hide flush is a final attempt.
 *
 * The snapshot arrives as a ref rather than a callback: a function argument to
 * a hook is treated as callable during render, and reading the session clock
 * (Date.now) during render isn't allowed. The ref is read only inside effects.
 */

export type SaveState = "idle" | "saving" | "saved" | "error";

export type SnapshotPayload = { state: ProgressSnapshot; durationSeconds: number };

type Options = {
  sessionId: string | null;
  /** Off before the session starts and after it's been submitted. */
  enabled: boolean;
  /** Changes when something completes. */
  signature: string;
  /** Reads the current snapshot at save time. Null until the logger sets it. */
  snapshotRef: { current: (() => SnapshotPayload) | null };
};

export function useSessionProgress({ sessionId, enabled, signature, snapshotRef }: Options) {
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  /**
   * Bumped when a draft is discarded. Without it, an attempt started over from
   * scratch that reaches the same first completion would produce an unchanged
   * signature, and the checkpoint effect — keyed on the signature — would never
   * re-run. The counter makes "this is a new draft" visible to the effect.
   */
  const [epoch, setEpoch] = useState(0);

  const inFlight = useRef(false);
  const queued = useRef(false);
  /** The current save chain, so `clear` can drain it before deleting. */
  const pending = useRef<Promise<void> | null>(null);
  /** Set while the draft is being torn down — no new writes until it's gone. */
  const closed = useRef(false);
  // The signature already persisted, so a re-render with unchanged completions
  // doesn't re-save.
  const savedSignature = useRef<string | null>(null);
  // Stable handles for the effects and the caller. Rebuilt after each render in
  // the effect below so they close over the current session id — a ref must not
  // be written while rendering.
  const saveRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const clearRef = useRef<() => Promise<void>>(() => Promise.resolve());

  useEffect(() => {
    async function runSave(): Promise<void> {
      const snapshot = snapshotRef.current;
      if (closed.current || !sessionId || !snapshot) return;
      inFlight.current = true;
      setSaveState("saving");
      try {
        const res = await fetch(`/api/sessions/${sessionId}/progress`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(snapshot()),
        });
        if (res.ok) {
          setSaveState("saved");
          setSavedAt(Date.now());
        } else {
          setSaveState("error");
        }
      } catch {
        // Offline, most likely. The next completion tries again.
        setSaveState("error");
      } finally {
        inFlight.current = false;
        if (queued.current) {
          queued.current = false;
          await runSave();
        }
      }
    }

    /**
     * A save fired while one is in flight is coalesced onto the running chain
     * rather than racing it, and returns that chain's promise — so awaiting a
     * save always means "everything requested so far has landed".
     */
    function save(): Promise<void> {
      if (inFlight.current) {
        queued.current = true;
        return pending.current ?? Promise.resolve();
      }
      const p = runSave();
      pending.current = p;
      return p;
    }

    saveRef.current = save;
    clearRef.current = async () => {
      if (!sessionId) return;
      // Stop writing, then let anything already in flight land before deleting.
      // A checkpoint that resolved after the DELETE would resurrect the draft,
      // and the athlete would be offered a resume of a session they've already
      // logged as history.
      closed.current = true;
      try {
        await pending.current;
      } catch {
        // A failed checkpoint is not a reason to keep the draft.
      }
      queued.current = false;
      pending.current = null;
      savedSignature.current = null;
      setSaveState("idle");
      setSavedAt(null);
      try {
        await fetch(`/api/sessions/${sessionId}/progress`, { method: "DELETE" });
      } catch {
        // A stale draft is harmless: it's only ever offered as a resume, and
        // the next attempt at this session overwrites it.
      }
      // Re-open: discarding a draft to start the session over must not leave
      // the fresh attempt uncheckpointed.
      closed.current = false;
      setEpoch((n) => n + 1);
    };
  });

  // The checkpoint itself: something completed, so persist it.
  useEffect(() => {
    if (!enabled || !sessionId) return;
    if (isEmptySignature(signature)) return; // nothing logged yet
    if (savedSignature.current === signature) return;
    savedSignature.current = signature;
    void saveRef.current();
  }, [enabled, sessionId, signature, epoch]);

  /**
   * Last-gasp save when the tab is hidden or closed. `visibilitychange` is the
   * event that actually fires on mobile when the app is backgrounded or the
   * phone locks — `beforeunload` frequently doesn't — and `pagehide` covers the
   * bfcache path. Both are cheap and idempotent, so both are wired up.
   */
  useEffect(() => {
    if (!enabled || !sessionId) return;
    const flush = () => {
      const snapshot = snapshotRef.current;
      if (!snapshot || closed.current) return;
      const body = JSON.stringify(snapshot());
      const url = `/api/sessions/${sessionId}/progress`;
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
      } else {
        void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
      }
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, sessionId, snapshotRef]);

  return {
    saveState,
    savedAt,
    /** Force a save now — on a failed submit, or on the way out of the page. */
    saveNow: () => saveRef.current(),
    /** Drop the draft: the session has been logged for real. */
    clear: () => clearRef.current(),
  };
}
