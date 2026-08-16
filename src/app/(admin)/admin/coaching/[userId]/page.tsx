"use client";

import { useParams } from "next/navigation";
import AthleteCoaching from "@/components/app/AthleteCoaching";
import { useCoaching } from "@/components/app/useCoaching";

export default function AdminAthleteCoachingPage() {
  const params = useParams();
  const userId = decodeURIComponent(String(params.userId ?? ""));
  const { data, loading, error } = useCoaching(`/api/admin/coaching/${encodeURIComponent(userId)}`);

  return (
    <AthleteCoaching
      data={data}
      loading={loading}
      error={error}
      heading={data?.email ?? userId}
    />
  );
}
