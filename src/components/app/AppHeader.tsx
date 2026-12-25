"use client";

import { useRouter } from "next/navigation";
import BottomNav from "@/components/app/BottomNav";

/**
 * App bar: just the IronLog wordmark, linking home.
 *
 * docs/ui-refactor.md problems #8 and #9: this used to also carry a
 * "New program" button (the only visible action, for an occasional task) and
 * a ten-item profile menu behind a 34px avatar (the hardest place on the
 * screen to reach, with nothing showing which destination you were on).
 * Today, Calendar and Workout history moved to the bottom nav; everything
 * else that menu held — Malvern FC, Manage programs, Freestyle session,
 * Round timer, Programming, Personal bests, Training preferences, New
 * program, and Sign out — moved to /more. See that page for the full list.
 *
 * BottomNav is mounted here, not duplicated at each call site, because this
 * component already sits on every screen the bar belongs on and only those —
 * see BottomNav's own comment.
 */
export default function AppHeader() {
  const router = useRouter();

  return (
    <>
      <div
        style={{
          background: "var(--color-bg-page)",
          borderBottom: "var(--border-hairline)",
          padding: "var(--space-3) var(--space-4)",
          display: "flex",
          alignItems: "center",
        }}
      >
        <h1
          style={{
            fontFamily: "var(--font-display)",
            color: "var(--color-brand-primary)",
            fontSize: "22px",
            fontWeight: 700,
            letterSpacing: "-0.01em",
            cursor: "pointer",
            margin: 0,
          }}
          onClick={() => router.push("/today")}
        >
          GymClub.app
        </h1>
      </div>
      <BottomNav />
    </>
  );
}
