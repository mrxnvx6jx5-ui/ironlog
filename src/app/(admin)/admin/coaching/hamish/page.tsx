"use client";

import AthleteCoaching from "@/components/app/AthleteCoaching";
import { useCoaching } from "@/components/app/useCoaching";

/**
 * The primary athlete's coaching detail, at a fixed address.
 *
 * A static segment, so Next matches this ahead of [userId]. The athlete is
 * resolved by email server-side rather than by a pinned Clerk id, so the route
 * keeps working if that identity is ever recreated.
 */
export default function PrimaryAthleteCoachingPage() {
  const { data, loading, error } = useCoaching("/api/admin/coaching/primary");

  return (
    <AthleteCoaching
      data={data}
      loading={loading}
      error={error}
      heading={data?.email ?? "Primary athlete"}
      subheading="The standing brief in SKILL.md §13 is written for this athlete. This is how the methodology resolves for them."
    />
  );
}
