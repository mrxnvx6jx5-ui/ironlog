import { timingSafeEqual } from "crypto";
import { getAdminStatus } from "@/lib/admin/auth";

/**
 * Auth for GET /api/admin/malvern-fc/rules, and NOWHERE ELSE.
 *
 * Every other admin route (including POST/versions/restore on this same
 * rules resource) goes through `adminRoute` — a real Clerk admin session,
 * full stop. This one route also accepts a bearer token
 * (MALVERN_RULES_READ_TOKEN), because the weekly generation workflow reads
 * the current rules from a GitHub Actions runner that has no Clerk session
 * to present.
 *
 * Deliberately a standalone function, not a generic `adminOrTokenRoute`
 * wrapper living next to `adminRoute`: a reusable wrapper invites the next
 * admin route to reach for it without re-deriving whether a bearer token
 * should really be able to read THAT data too. Keeping it to one named
 * function with one call site keeps the token's reach visible.
 */

export type RulesReadAuth = { ok: true } | { ok: false; status: 401 | 403 };

/** Constant-time comparison, so a wrong token can't be brute-forced one byte at a time via response latency. */
function tokenMatches(token: string, expected: string): boolean {
  if (token.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

export async function checkRulesReadAuth(request: Request): Promise<RulesReadAuth> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
  const expected = process.env.MALVERN_RULES_READ_TOKEN;

  if (token && expected && tokenMatches(token, expected)) {
    return { ok: true };
  }

  const status = await getAdminStatus();
  if (!status.user) return { ok: false, status: 401 };
  if (!status.isAllowlisted) return { ok: false, status: 403 };
  return { ok: true };
}
