import { getAdminStatus } from "@/lib/admin/auth";
import MorePageClient from "./MorePageClient";

/**
 * Server component so the Admin row's visibility is a real server decision,
 * not a client-side guess that could flash or be spoofed — see
 * MorePageClient's own comment.
 */
export default async function MorePage() {
  const status = await getAdminStatus();
  return <MorePageClient isAdmin={status.isAllowlisted} />;
}
