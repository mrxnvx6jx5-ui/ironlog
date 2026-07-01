import { getAdminStatus } from "@/lib/admin/auth";
import { notFound, redirect } from "next/navigation";
import AdminConsole from "./AdminConsole";

export default async function AdminPage() {
  const status = await getAdminStatus();
  if (!status.user) redirect("/admin/sign-in");
  if (!status.isAllowlisted) notFound();
  return <AdminConsole />;
}
