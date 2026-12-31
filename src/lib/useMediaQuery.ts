"use client";

import { useEffect, useState } from "react";

/**
 * Generic `matchMedia` hook — same shape as useCompactLandscape.ts, pulled
 * out once a second caller (docs/admin-ui.md Step 3's table/stacked-rows
 * breakpoint) needed the identical pattern with a different query.
 *
 * Matched after mount, never during render: `matchMedia` doesn't exist on
 * the server, so the first paint always uses the `false` default and the
 * real layout swaps in immediately after.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const apply = () => setMatches(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [query]);

  return matches;
}
