"use client";

import { notFound } from "next/navigation";
import AdminConsole from "@/app/(admin)/admin/AdminConsole";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { DEV_USERS } from "@/lib/dev/admin-users-fixtures";

/**
 * Admin UI Step 2 (docs/admin-ui.md): dev-only preview of the real users
 * screen and delete dialog — type the account's email to see the button
 * enable. The "You" row (self-delete blocked) only shows when actually
 * signed in as one of these ids via Clerk, which this preview doesn't fake.
 */
export default function AdminUsersPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const users = DEV_USERS.map((u) => ({ ...u }));

  installDevFetchStub([
    exact("/api/admin/users", () => jsonResponse({ users })),
    exact("/api/admin/users", (_full, init) => {
      const body = JSON.parse(init!.body as string) as { userId: string };
      const idx = users.findIndex((u) => u.id === body.userId);
      if (idx === -1) return jsonResponse({ error: "Not found" }, 404);
      users.splice(idx, 1);
      return jsonResponse({ deleted: true });
    }, "DELETE"),
  ]);

  return <AdminConsole />;
}
