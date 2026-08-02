import { NextResponse } from "next/server";
import { getAdminStatus, type AdminStatus } from "@/lib/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Wrapper for admin API routes — the counterpart to `authedRoute`.
 *
 * Admin routes are gated by the ADMIN_EMAILS allowlist rather than by userId,
 * and read across all users by design, so they can't use the athlete wrapper.
 * The `requireAdmin` guard was written out identically in three files, which is
 * three chances for the 401/403 pair to drift apart.
 *
 * The distinction the two statuses carry matters: 401 means "not signed in",
 * 403 means "signed in but not an admin". Collapsing them would leave a signed-in
 * non-admin retrying a sign-in that was never the problem.
 */

export type AdminContext<P> = {
  admin: NonNullable<AdminStatus["user"]>;
  db: ReturnType<typeof createAdminClient>;
  request: Request;
  params: P;
};

type NextContext<P> = { params?: Promise<P> } | undefined;

export function adminRoute<P = Record<string, string>>(
  handler: (ctx: AdminContext<P>) => Promise<Response>,
) {
  return async function (request: Request, context: NextContext<P>): Promise<Response> {
    try {
      const status = await getAdminStatus();
      if (!status.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      if (!status.isAllowlisted) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

      const params = context?.params ? await context.params : ({} as P);
      return await handler({ admin: status.user, db: createAdminClient(), request, params });
    } catch (e) {
      console.error("[api/admin] unhandled route error", e);
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  };
}
