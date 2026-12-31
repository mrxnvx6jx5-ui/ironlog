import { getAdminStatus } from "@/lib/admin/auth";
import { redirect } from "next/navigation";
import AdminConsole from "./AdminConsole";
import { AdminAccessDenied } from "./AdminAccessDenied";

export default async function AdminPage() {
  const status = await getAdminStatus();
  // Anonymous visitors are already sent to /admin/sign-in by the proxy; this is
  // belt-and-suspenders.
  if (!status.user) redirect("/admin/sign-in");
  // Signed in but not on the ADMIN_EMAILS allowlist — explain why instead of a
  // bare 404, so a misconfigured allowlist is obvious to the operator.
  if (!status.isAllowlisted) return <AdminAccessDenied email={status.user.email} />;
  return <AdminConsole />;
}
