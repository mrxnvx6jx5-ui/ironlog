import { auth, currentUser } from "@clerk/nextjs/server";

// ---------------------------------------------------------------------------
// Pure helpers (no IO) — unit tested.
// ---------------------------------------------------------------------------

export function parseAdminEmails(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(
  email: string | null | undefined,
  raw: string | undefined | null = process.env.ADMIN_EMAILS,
): boolean {
  if (!email) return false;
  return parseAdminEmails(raw).includes(email.trim().toLowerCase());
}

// ---------------------------------------------------------------------------
// Clerk-backed admin context.
//
// Admin authentication is handled by Clerk (separate from the Supabase auth
// used by regular app users). A signed-in Clerk user is an admin only if their
// primary email is on the ADMIN_EMAILS allowlist.
// ---------------------------------------------------------------------------

export type AdminStatus = {
  user: { id: string; email: string | null } | null;
  isAllowlisted: boolean;
};

export async function getAdminStatus(): Promise<AdminStatus> {
  const { userId } = await auth();
  if (!userId) return { user: null, isAllowlisted: false };

  const user = await currentUser();
  const email =
    user?.primaryEmailAddress?.emailAddress ??
    user?.emailAddresses?.[0]?.emailAddress ??
    null;

  return { user: { id: userId, email }, isAllowlisted: isAdminEmail(email) };
}
