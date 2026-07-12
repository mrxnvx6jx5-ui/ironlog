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
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <AppHeader />
      <div style={{ maxWidth: "480px", margin: "0 auto", padding: "24px 20px 80px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#111827", marginBottom: "4px" }}>Round timer</h1>
        <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px" }}>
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
