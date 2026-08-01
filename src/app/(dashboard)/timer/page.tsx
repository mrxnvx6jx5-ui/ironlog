"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import RoundTimer, { type TimerConfig } from "@/components/app/RoundTimer";

function TimerInner() {
  const params = useSearchParams();
  const num = (k: string) => {
    const v = params.get(k);
    return v != null && v !== "" ? Number(v) : undefined;
  };
  const initial: Partial<TimerConfig> = {
    work: num("work"), rest: num("rest"), sets: num("sets"), rounds: num("rounds"), roundRest: num("roundRest"),
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "480px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", color: "var(--color-text-primary)", marginBottom: "var(--space-1)" }}>Round timer</h1>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)" }}>
          Interval timer with work/rest, sets per round and rest between rounds. Bell on work start/stop, a distinct chime at the end of each round.
        </p>
        <RoundTimer initial={initial} />
      </div>
    </div>
  );
}

export default function TimerPage() {
  return <Suspense><TimerInner /></Suspense>;
}
