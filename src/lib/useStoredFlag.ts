"use client";

import { useEffect, useState } from "react";

/**
 * A boolean the device remembers.
 *
 * For preferences that belong to the screen you're on rather than the athlete —
 * whether to show exercise videos, say. Those are about the phone in your hand,
 * so they live in localStorage rather than costing a column and a round trip.
 *
 * The stored value is read after mount, never during render: localStorage
 * doesn't exist while rendering on the server, and reading it during render
 * would make the component non-idempotent. That means the first paint always
 * shows `fallback` — which is why the default must be the safe one to see for a
 * moment (hidden, off, collapsed) rather than the expensive one.
 */
export function useStoredFlag(key: string, fallback: boolean): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState(fallback);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored !== null) setValue(stored === "1");
    } catch {
      // Private mode, or storage disabled. The default stands.
    }
  }, [key]);

  const set = (next: boolean) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, next ? "1" : "0");
    } catch {
      // Not persisting is survivable; not applying the choice is not.
    }
  };

  return [value, set];
}
