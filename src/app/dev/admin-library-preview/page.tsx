"use client";

import { notFound } from "next/navigation";
import AdminLibraryPage from "@/app/(admin)/admin/library/page";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { DEV_LIBRARY } from "@/lib/dev/admin-library-fixtures";

/**
 * Admin UI Step 2 (docs/admin-ui.md): dev-only preview of the real library
 * list against invented exercises covering every status, a renamed exercise,
 * and one that counts toward no training type. 404s outside development,
 * same convention as every other src/app/dev page.
 */
export default function AdminLibraryPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  const library = DEV_LIBRARY.map((e) => ({ ...e }));

  installDevFetchStub([
    exact("/api/admin/library", () => jsonResponse({ exercises: library })),
    exact("/api/admin/library", (_full, init) => {
      const body = JSON.parse(init!.body as string) as { id: string; isActive?: boolean };
      const row = library.find((e) => e.id === body.id);
      if (!row) return jsonResponse({ error: "Not found" }, 404);
      if (body.isActive !== undefined) {
        row.isActive = body.isActive;
        row.status = row.isArchived ? "archived" : row.isActive ? "available" : "inactive";
      }
      return jsonResponse(row);
    }, "PATCH"),
  ]);

  return <AdminLibraryPage />;
}
