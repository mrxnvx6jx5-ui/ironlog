"use client";

import { notFound } from "next/navigation";
import NewExercisePage from "@/app/(admin)/admin/library/new/page";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { DEV_LIBRARY } from "@/lib/dev/admin-library-fixtures";

/**
 * Admin UI Step 2 (docs/admin-ui.md): dev-only preview of the real add-
 * exercise form — the same shared form the edit screen uses, with invented
 * existing names so the live duplicate-name check has something to match.
 */
export default function AdminLibraryNewPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  installDevFetchStub([
    exact("/api/admin/library", () => jsonResponse({ exercises: DEV_LIBRARY })),
    exact("/api/admin/library", () => jsonResponse({ error: "Could not save this exercise. Please try again." }, 500), "POST"),
  ]);

  return <NewExercisePage />;
}
