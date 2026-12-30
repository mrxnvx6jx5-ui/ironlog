"use client";

import { notFound } from "next/navigation";
import AdminCoachingPage from "@/app/(admin)/admin/coaching/page";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { DEV_ATHLETES, DEV_METHODOLOGY_SECTIONS } from "@/lib/dev/admin-coaching-fixtures";

/**
 * Admin UI Step 2 (docs/admin-ui.md): dev-only preview of the real coaching
 * list against invented athletes — one with saved usual exercise types, one
 * with none ("Weights (default)").
 */
export default function AdminCoachingPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  installDevFetchStub([
    exact("/api/admin/coaching", () => jsonResponse({ sections: DEV_METHODOLOGY_SECTIONS, athletes: DEV_ATHLETES })),
  ]);

  return <AdminCoachingPage />;
}
