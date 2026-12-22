"use client";

import { useEffect, useState } from "react";

/**
 * Same shape as useCompactLandscape (see that file): matchMedia doesn't exist
 * on the server, so the first paint always assumes motion is fine, and the
 * static pose swaps in immediately after mount if the OS setting says
 * otherwise. Re-evaluated on change, so toggling the OS setting mid-session
 * (or in a test) takes effect without a reload.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return reduced;
}
