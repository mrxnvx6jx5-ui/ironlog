import { getAdminStatus } from "@/lib/admin/auth";
import { notFound, redirect } from "next/navigation";
import AdminConsole from "./AdminConsole";

export default async function AdminPage() {
  const status = await getAdminStatus();
  if (!status.user) redirect("/login");
  if (!status.isAllowlisted) notFound();
  if (!status.isElevated) redirect("/admin/verify");
  return <AdminConsole currentUserId={status.user.id} />;
}
