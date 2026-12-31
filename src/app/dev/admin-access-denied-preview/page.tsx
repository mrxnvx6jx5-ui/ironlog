"use client";

import { notFound } from "next/navigation";
import { AdminAccessDenied } from "@/app/(admin)/admin/AdminAccessDenied";

/**
 * docs/admin-ui.md Step 3: the "No admin access" screen — reachable live
 * only by actually signing in as a non-admin Clerk account, so this renders
 * it directly with an invented email instead.
 */
export default function AdminAccessDeniedPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <AdminAccessDenied email="stranger@example.com" />;
}
