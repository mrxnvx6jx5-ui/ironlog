import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import LogPreviewClient from "./LogPreviewClient";
import { MIXED_SESSION } from "@/lib/dev/log-fixtures";

/**
 * UI refactor Step 0 (docs/ui-refactor.md): dev-only preview of the real
 * workout logger against invented data. 404s outside development — see
 * src/proxy.ts for the matching public-route carve-out (no auth, no user
 * data), same pattern as src/app/dev/exercise-animations/page.tsx.
 *
 * The real logger does `if (!sessionId) router.push("/today")` on mount
 * (src/app/(dashboard)/log/page.tsx) — a route this preview's fetch stub
 * doesn't cover, and doesn't need to, because this page guarantees
 * `sessionId` is always present before LogPreviewClient ever mounts: missing
 * it here redirects (server-side, before any client code runs) to this same
 * path with the default id appended, rather than leaving a developer who
 * forgets the query param to fall through to the real, signed-in /today.
 *
 * Optional &resume=resting|alldone and &failSave=1 — see LogPreviewClient.
 */
export default async function LogPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();

  const params = await searchParams;
  if (!params.sessionId) {
    const qs = new URLSearchParams();
    qs.set("sessionId", MIXED_SESSION.id);
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) continue;
      for (const v of Array.isArray(value) ? value : [value]) qs.append(key, v);
    }
    redirect(`/dev/log-preview?${qs.toString()}`);
  }

  return (
    <Suspense>
      <LogPreviewClient />
    </Suspense>
  );
}
