"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import RoundTimer, { type TimerConfig } from "@/components/app/RoundTimer";
import { useCompactLandscape } from "@/lib/useCompactLandscape";

function TimerInner() {
  const params = useSearchParams();
  // Sideways the timer itself goes two-column, so the page has to widen to hold
  // it — and the standing copy above it has to get out of the way.
  const compact = useCompactLandscape();
  const num = (k: string) => {
    const v = params.get(k);
    return v != null && v !== "" ? Number(v) : undefined;
  };
  const initial: Partial<TimerConfig> = {
    work: num("work"), rest: num("rest"), sets: num("sets"), rounds: num("rounds"), roundRest: num("roundRest"),
  };

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: compact ? "860px" : "480px", margin: "0 auto", padding: compact ? "var(--space-2) var(--space-4) var(--space-4)" : "var(--space-4) var(--space-4) var(--space-10)" }}>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: compact ? "var(--text-h3-size)" : "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", color: "var(--color-text-primary)", marginBottom: compact ? "var(--space-2)" : "var(--space-1)" }}>Round timer</h1>
        {/* The explanation is for someone deciding whether to use this screen.
            Sideways, mid-session, they have already decided — and it costs a
            third of the page. */}
        {!compact && (
          <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)" }}>
            Interval timer with work/rest, sets per round and rest between rounds. Bell on work start/stop, a distinct chime at the end of each round.
          </p>
        )}
        <RoundTimer initial={initial} />
      </div>
    </div>
  );
}

export default function TimerPage() {
  return <Suspense><TimerInner /></Suspense>;
}
