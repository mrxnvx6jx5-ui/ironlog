"use client";

import { notFound } from "next/navigation";
import AdminAthleteCoachingPage from "@/app/(admin)/admin/coaching/[userId]/page";
import { installDevFetchStub, jsonResponse, prefix } from "@/lib/dev/fetch-stub";
import { DEV_ATHLETE_DETAIL } from "@/lib/dev/admin-coaching-fixtures";

/**
 * Admin UI Step 2 (docs/admin-ui.md): dev-only preview of the athlete detail
 * screen for an athlete with no saved usual exercise types — "Weights
 * (default)" should show, not a blank value.
 */
export default function AdminCoachingDetailPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  installDevFetchStub([
    prefix("/api/admin/coaching/", () => jsonResponse(DEV_ATHLETE_DETAIL)),
  ]);

  return <AdminAthleteCoachingPage />;
}
