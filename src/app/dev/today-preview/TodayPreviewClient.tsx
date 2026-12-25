"use client";

import { useSearchParams } from "next/navigation";
import TodayPage from "@/app/(dashboard)/today/page";
import { installDevFetchStub, jsonResponse, prefix } from "@/lib/dev/fetch-stub";
import { TODAY_STATES } from "@/lib/dev/today-fixtures";

/**
 * Renders the REAL Today page (src/app/(dashboard)/today/page.tsx) outside the
 * (dashboard) route group, so it never passes through that group's layout —
 * the layout is a server component that calls Clerk's `auth()` and queries
 * Supabase directly (onboarding status). Importing the page component here
 * instead of navigating to /today is what keeps this preview off Supabase
 * entirely.
 *
 * The one real network dependency left is Clerk's own ClerkProvider (from the
 * root layout, which every route — including this one — sits under). It
 * reports a signed-out user, which is all AppHeader reads; no user data is
 * fetched or shown.
 */
export default function TodayPreviewClient() {
  const params = useSearchParams();
  const stateKey = params.get("state") ?? "normal";
  const fixture = TODAY_STATES[stateKey] ?? TODAY_STATES.normal;

  // Installed during render, before TodayPage's own effect (which fires the
  // /api/schedule fetch) ever runs — see src/lib/dev/fetch-stub.ts.
  installDevFetchStub([
    prefix("/api/schedule", () => jsonResponse({ scheduled: fixture.scheduled, breaks: fixture.breaks })),
  ]);

  return <TodayPage />;
}
