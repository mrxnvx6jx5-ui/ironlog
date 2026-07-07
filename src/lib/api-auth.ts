import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Authed =
  | { error: NextResponse; userId: null; db: null }
  | { error: null; userId: string; db: ReturnType<typeof createAdminClient> };

/**
 * Authenticate an API request with Clerk and hand back a service-role Supabase
 * client for the data layer. Every query must still be scoped by `userId`
 * (e.g. `.eq("userId", userId)`) — the service-role client bypasses RLS.
 *
 *   const { error, userId, db } = await authed();
 *   if (error) return error;
 *   const { data } = await db.from("Program").select("*").eq("userId", userId);
 */
export async function authed(): Promise<Authed> {
  const { userId } = await auth();
  if (!userId) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      userId: null,
      db: null,
    };
  }
  return { error: null, userId, db: createAdminClient() };
}
