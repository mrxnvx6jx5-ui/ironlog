import { notFound } from "next/navigation";
import { Suspense } from "react";
import EditHistoryPreviewClient from "./EditHistoryPreviewClient";

/**
 * History weights Step 3 (docs/edit-history-weights.md): dev-only preview of
 * the real exercise history page against invented data. 404s outside
 * development — see src/proxy.ts for the matching public-route carve-out (no
 * auth, no user data), same pattern as src/app/dev/exercise-animations.
 *
 * Visit /dev/edit-history-preview/Dumbbell%20Lunges for the flagged scenario
 * (src/lib/dev/edit-history-fixtures.ts has the full list: a flagged set with
 * a suggestion and a batch-correct candidate, an already-corrected set, and
 * an already-confirmed set). Optional &stale=1 (every PATCH 409s) and
 * &failSave=1 (every PATCH 500s) — see EditHistoryPreviewClient.
 */
export default function EditHistoryPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <Suspense>
      <EditHistoryPreviewClient />
    </Suspense>
  );
}
