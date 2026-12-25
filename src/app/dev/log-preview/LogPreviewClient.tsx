"use client";

import { useSearchParams } from "next/navigation";
import LogWorkoutPage from "@/app/(dashboard)/log/page";
import { installDevFetchStub, jsonResponse, exact, prefix } from "@/lib/dev/fetch-stub";
import { MIXED_SESSION, EMPTY_LAST_SETS, buildRestingDraft, buildAllDoneDraft } from "@/lib/dev/log-fixtures";

/**
 * Renders the REAL workout logger (src/app/(dashboard)/log/page.tsx) outside
 * the (dashboard) route group — see the comment in ../today-preview's client
 * component for why that matters (no Supabase, no auth).
 *
 * The logger reads `sessionId` itself via useSearchParams, so the preview's
 * own URL carries it: /dev/log-preview?sessionId=dev-session-mixed. Two extra
 * params this wrapper reads select a starting state:
 *
 *   resume=resting  — a draft where the main lift's last working set is still
 *                      open; ticking it (one tap) completes the round and
 *                      starts its 150s rest — the "resting" state.
 *   resume=alldone  — a draft where every set, in every exercise shape, is
 *                      already ticked and the AMRAP finisher is marked
 *                      complete — the "all sets done" state.
 *   failSave=1      — makes the finish POST (`/api/sessions/log`) fail, for
 *                      the "a failed save" state. Combine with resume=alldone
 *                      so "End workout" calls doFinish() directly (nothing
 *                      left to confirm away).
 *
 * With neither resume param the logger starts on its normal splash screen —
 * "normal sets", "long exercise name", "superset", "per-side", "timed",
 * "distance" and "AMRAP" are all reachable from there by starting the session
 * and switching section tabs; nothing need be pre-ticked for those.
 */
export default function LogPreviewClient() {
  const params = useSearchParams();
  const resume = params.get("resume");
  const failSave = params.get("failSave") === "1";
  const sessionId = MIXED_SESSION.id;

  const draft = resume === "resting" ? buildRestingDraft() : resume === "alldone" ? buildAllDoneDraft() : null;

  installDevFetchStub([
    exact(`/api/sessions/${sessionId}`, () => jsonResponse(MIXED_SESSION)),
    exact(`/api/sessions/${sessionId}/last-sets`, () => jsonResponse({ lastByExercise: EMPTY_LAST_SETS })),
    exact(`/api/sessions/${sessionId}/suggestions`, () => jsonResponse({ outcome: { label: "Finisher" }, suggestions: [] })),
    exact("/api/library", () => jsonResponse({ exercises: [] })),
    exact("/api/onboarding", () => jsonResponse({ preferences: { sex: "male", bodyweightKg: 83 } })),
    prefix("/api/schedule", () => jsonResponse({ scheduled: [], breaks: [] })),
    // Any method, any verb: GET reads the checkpoint (a draft, or none);
    // PUT/POST/DELETE are the checkpoint writer and its beacon-flush fallback
    // and its teardown — the preview doesn't need to persist any of them.
    prefix(`/api/sessions/${sessionId}/progress`, (_full, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method !== "GET") return jsonResponse({ ok: true });
      if (!draft) return jsonResponse({ progress: null });
      return jsonResponse({
        progress: { state: draft, durationSeconds: 612, updatedAt: new Date(0).toISOString() },
      });
    }),
    exact(
      "/api/sessions/log",
      () =>
        failSave
          ? jsonResponse({ error: "Could not save your workout. Check your connection and try again." }, 500)
          : jsonResponse({ id: "dev-log-1" }),
      "POST",
    ),
    exact("/api/feedback", () => jsonResponse({ ok: true }), "POST"),
  ]);

  return <LogWorkoutPage />;
}
