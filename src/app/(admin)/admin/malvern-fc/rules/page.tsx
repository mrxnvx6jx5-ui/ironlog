import { redirect } from "next/navigation";
import { getAdminStatus } from "@/lib/admin/auth";
import RulesEditor from "./RulesEditor";

/**
 * Auth guard matches src/app/(admin)/admin/page.tsx exactly. A non-admin
 * session is sent to /admin itself rather than duplicating its
 * "No admin access" screen here — one place renders that denial.
 */
export default async function MalvernFcRulesPage() {
  const status = await getAdminStatus();
  if (!status.user) redirect("/admin/sign-in");
  if (!status.isAllowlisted) redirect("/admin");
  return <RulesEditor />;
}
