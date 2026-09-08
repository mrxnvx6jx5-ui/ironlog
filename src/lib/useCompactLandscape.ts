"use client";

import { useEffect, useState } from "react";

/**
 * A phone held sideways.
 *
 * Wide, and with almost no room above or below: an iPhone 16 in landscape is
 * 852×393 before the browser's own chrome, which leaves roughly 340px of page.
 * Anything stacked vertically — a timer's big clock over its config over its
 * controls — pushes the part that matters off the screen, and a countdown you
 * have to scroll to is a countdown you can't use mid-set.
 *
 * The query is deliberately orientation-gated rather than height-only, so a
 * short *portrait* window (a small laptop browser, a split view) keeps the
 * layout it was designed for.
 */
export const COMPACT_LANDSCAPE_QUERY = "(orientation: landscape) and (max-height: 520px)";

/**
 * Matched after mount, never during render: `matchMedia` doesn't exist on the
 * server, so the first paint is always the tall layout and the sideways one
 * swaps in immediately after. Re-evaluated on every change, which is what makes
 * turning the phone mid-session work.
 */
export function useCompactLandscape(): boolean {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(COMPACT_LANDSCAPE_QUERY);
    const apply = () => setCompact(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return compact;
}
