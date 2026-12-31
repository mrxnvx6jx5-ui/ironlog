"use client";

import { notFound } from "next/navigation";
import AdminMalvernFcPage from "@/app/(admin)/admin/malvern-fc/page";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { DEV_MALVERN_FC } from "@/lib/dev/admin-malvern-fc-fixtures";

/** docs/admin-ui.md Step 3: dev-only preview of the Malvern FC session editor. */
export default function AdminMalvernFcPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const content = { ...DEV_MALVERN_FC };

  installDevFetchStub([
    exact("/api/admin/malvern-fc", () => jsonResponse(content)),
    exact("/api/admin/malvern-fc", (_full, init) => jsonResponse({ ...content, ...JSON.parse(init!.body as string) }), "PUT"),
  ]);

  return <AdminMalvernFcPage />;
}
