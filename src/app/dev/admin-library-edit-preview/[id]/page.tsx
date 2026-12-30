"use client";

import { notFound } from "next/navigation";
import EditExercisePage from "@/app/(admin)/admin/library/[id]/page";
import { installDevFetchStub, jsonResponse, prefix } from "@/lib/dev/fetch-stub";
import { DEV_LIBRARY } from "@/lib/dev/admin-library-fixtures";

/**
 * Admin UI Step 2 (docs/admin-ui.md): dev-only preview of the real edit
 * screen. The id in the URL selects which invented fixture loads — see
 * src/lib/dev/admin-library-fixtures.ts for the available ids (an available
 * exercise with cues, one without, and an archived, read-only one). An
 * unknown id isn't specially handled here — it reaches the real page's own
 * "Could not load this exercise" error state, which is worth previewing too.
 */
export default function AdminLibraryEditPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const library = DEV_LIBRARY.map((e) => ({ ...e }));

  installDevFetchStub([
    prefix("/api/admin/library/", (full, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      const targetId = full.split("/api/admin/library/")[1]?.split("?")[0];
      const row = library.find((e) => e.id === decodeURIComponent(targetId ?? ""));
      if (!row) return jsonResponse({ error: "Not found" }, 404);
      if (method === "PATCH" && init?.body) {
        const body = JSON.parse(init.body as string) as Record<string, unknown>;
        Object.assign(row, body);
      }
      return jsonResponse(row);
    }),
  ]);

  return <EditExercisePage />;
}
