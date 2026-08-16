import { NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { adminRoute } from "@/lib/admin/route";
import { badRequest } from "@/lib/api-route";
import { buildAthleteCoaching } from "@/lib/coaching/athlete-detail";

/**
 * How the coaching methodology resolves for one athlete, by Clerk id.
 *
 * The payload is built by the shared helper so this and the fixed
 * primary-athlete route can never disagree about the same person.
 */
export const GET = adminRoute<{ userId: string }>(async ({ db, params }) => {
  const userId = decodeURIComponent(params.userId ?? "").trim();
  if (!userId) return badRequest("A user id is required");

  let email: string | null = null;
  try {
    const clerk = await clerkClient();
    email = (await clerk.users.getUser(userId)).primaryEmailAddress?.emailAddress ?? null;
  } catch {
    // A preferences row can outlive its Clerk identity; the rest is still useful.
  }

  return NextResponse.json(await buildAthleteCoaching(db, userId, email));
});
