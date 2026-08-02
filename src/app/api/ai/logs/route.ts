import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";

/** Recent generation attempts, for the coach's history panel. */
export const GET = authedRoute(async ({ userId, db }) => {
  const { data: logs, error } = await db
    .from("GenerationLog")
    .select("id, createdAt, modelVersion, status, programId")
    .eq("userId", userId)
    .order("createdAt", { ascending: false })
    .limit(20);

  if (error) return serverError(error.message);
  return NextResponse.json(logs);
});
