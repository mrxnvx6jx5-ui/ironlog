import { createClient } from "@supabase/supabase-js";

/**
 * Service-role Supabase client for admin-only, cross-user operations
 * (listing all users, deleting auth users). SERVER ONLY — never import
 * this into client components; it bypasses Row Level Security.
 *
 * On latency, because this is where every query starts and vercel.json cannot
 * hold a comment: the functions are pinned to `syd1`, next to the athlete. They
 * used to run in `iad1` (Vercel's default) while the database sits in Supabase's
 * ap-southeast-1 — so a request went Sydney -> Washington -> Singapore and back,
 * and a route that made two queries in series paid the Pacific twice. A 401 that
 * never reached the database took 402ms; the same edge served a page in 59ms.
 *
 * `syd1` rather than `sin1` (beside the database) because the user leg is paid
 * on every request and the database leg only per query: the read routes now make
 * one round trip each, and page renders make none. If a write path ever grows to
 * three or four serial queries and starts to matter, moving to `sin1` flips that
 * trade the other way.
 *
 * The corollary for anything written here: prefer one query, or parallel
 * queries, over a chain of awaits. Each extra `await` in series is a full
 * Sydney-Singapore round trip added to whatever the athlete is waiting for.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("Supabase admin client requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
