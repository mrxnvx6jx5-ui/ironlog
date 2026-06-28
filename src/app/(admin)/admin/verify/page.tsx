import { getAdminStatus } from "@/lib/admin/auth";
import { notFound, redirect } from "next/navigation";
import AdminVerifyClient from "./AdminVerifyClient";

export default async function AdminVerifyPage() {
  const status = await getAdminStatus();
  if (!status.user) redirect("/login");
  if (!status.isAllowlisted) notFound();
  if (status.isElevated) redirect("/admin");
  return <AdminVerifyClient email={status.user.email ?? ""} />;
}
