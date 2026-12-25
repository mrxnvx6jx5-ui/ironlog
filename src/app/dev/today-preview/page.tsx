import { notFound } from "next/navigation";
import { Suspense } from "react";
import TodayPreviewClient from "./TodayPreviewClient";

/**
 * UI refactor Step 0 (docs/ui-refactor.md): dev-only preview of the real
 * Today page against invented data. 404s outside development — see
 * src/proxy.ts for the matching public-route carve-out (no auth, no user
 * data), same pattern as src/app/dev/exercise-animations/page.tsx.
 *
 * ?state= selects a fixture from src/lib/dev/today-fixtures.ts: normal,
 * long-name, completed, two-sessions, rest, break.
 */
export default function TodayPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <Suspense>
      <TodayPreviewClient />
    </Suspense>
  );
}
