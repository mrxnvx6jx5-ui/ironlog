"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import ExerciseDetailPage from "@/app/(dashboard)/history/exercise/[name]/page";
import { installDevFetchStub, jsonResponse, exact, prefix } from "@/lib/dev/fetch-stub";
import { EDIT_HISTORY_WORKOUTS, type DevWorkout } from "@/lib/dev/edit-history-fixtures";

/**
 * Renders the REAL exercise history page (src/app/(dashboard)/history/
 * exercise/[name]/page.tsx) against invented data, outside the (dashboard)
 * route group — same reasoning as ../../today-preview/TodayPreviewClient.tsx:
 * no Supabase, no auth, nothing but Clerk's signed-out ClerkProvider.
 *
 * `useParams()` inside the real page resolves `name` from THIS route's own
 * `[name]` segment — matching dynamic-segment names is what makes importing
 * the page directly work rather than needing a second copy of it.
 */
export default function EditHistoryPreviewClient() {
  const params = useSearchParams();
  const stale = params.get("stale") === "1";
  const failSave = params.get("failSave") === "1";

  // Cloned once per mount, not per render, so a save genuinely mutates state
  // the next GET /api/history sees — this preview is interactive, not a
  // static mock, which is what makes "stats updating after a save" visible.
  const workouts = useMemo<DevWorkout[]>(() => JSON.parse(JSON.stringify(EDIT_HISTORY_WORKOUTS)) as DevWorkout[], []);

  installDevFetchStub([
    exact("/api/history", () => jsonResponse({ workouts })),
    prefix("/api/exercise-animation", () => jsonResponse({ animation: null })),
    prefix("/api/workouts/", (_full, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method !== "PATCH") return jsonResponse({ ok: true });
      if (stale) return jsonResponse({ error: "This set has changed since you opened it. Reload and try again." }, 409);
      if (failSave) return jsonResponse({ error: "Could not save. Check your connection and try again." }, 500);

      const body = JSON.parse((init?.body as string) ?? "{}") as {
        action: "correct" | "confirm" | "restore";
        setIds?: string[];
        setId?: string;
        expectedLoad: number;
        newLoad?: number;
      };
      const ids = body.setIds ?? (body.setId ? [body.setId] : []);
      const updated: unknown[] = [];
      for (const w of workouts) {
        for (const s of w.sets) {
          if (!ids.includes(s.id) || s.load !== body.expectedLoad) continue;
          if (body.action === "correct" && body.newLoad !== undefined) {
            if (s.originalLoad === null) s.originalLoad = body.expectedLoad;
            s.load = body.newLoad;
          } else if (body.action === "confirm") {
            s.loadConfirmedAt = new Date().toISOString();
          } else if (body.action === "restore" && s.originalLoad !== null) {
            s.load = s.originalLoad;
            s.originalLoad = null;
          }
          updated.push(s);
        }
      }
      if (updated.length === 0) {
        return jsonResponse({ error: "This set has changed since you opened it. Reload and try again." }, 409);
      }
      return jsonResponse({ sets: updated });
    }),
  ]);

  return <ExerciseDetailPage />;
}
