import { NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { adminRoute } from "@/lib/admin/route";
import { badRequest } from "@/lib/api-route";
import { buildAthleteCoaching } from "@/lib/coaching/athlete-detail";
import { PRIMARY_ATHLETE_EMAIL, isPrimaryAthlete } from "@/lib/coaching/primary-athlete";

/**
 * The primary athlete's coaching detail, at a fixed address.
 *
 * Resolved by email rather than a hardcoded Clerk id: an id changes if the
 * identity is ever recreated, and this route would then silently describe
 * nobody. Looking it up each time costs one Clerk call and cannot go stale.
 *
 * Static segment, so Next matches this ahead of [userId].
 */
export const GET = adminRoute(async ({ db }) => {
  const clerk = await clerkClient();
  const { data: users } = await clerk.users.getUserList({ limit: 200 });

  const match = users.find((u) =>
    isPrimaryAthlete(u.primaryEmailAddress?.emailAddress) ||
    u.emailAddresses?.some((e) => isPrimaryAthlete(e.emailAddress)),
  );

  if (!match) {
    return badRequest(`No athlete found with the email ${PRIMARY_ATHLETE_EMAIL}`, 404);
  }

  const email = match.primaryEmailAddress?.emailAddress ?? PRIMARY_ATHLETE_EMAIL;
  return NextResponse.json(await buildAthleteCoaching(db, match.id, email));
});
