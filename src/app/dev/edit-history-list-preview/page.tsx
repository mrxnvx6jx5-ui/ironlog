"use client";

import { notFound } from "next/navigation";
import HistoryPage from "@/app/(dashboard)/history/page";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { EDIT_HISTORY_WORKOUTS } from "@/lib/dev/edit-history-fixtures";

/**
 * History weights Step 3 (docs/edit-history-weights.md): dev-only preview of
 * the real /history page against invented data, for the one-line "some sets
 * look wrong in: ..." notice. 404s outside development, same convention as
 * every other src/app/dev page — `notFound()` works from a Client Component
 * too, not just a Server Component.
 */
export default function EditHistoryListPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  installDevFetchStub([
    exact("/api/history", () => jsonResponse({ workouts: EDIT_HISTORY_WORKOUTS })),
    exact("/api/history", () => jsonResponse({ deleted: true }), "DELETE"),
  ]);

  return <HistoryPage />;
}
