import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";

export const GET = authedRoute(async ({ userId, db }) => {
  const { data: programs, error } = await db
    .from("Program")
    .select(`*, sessions:Session(*, exercises:Exercise(*))`)
    .eq("userId", userId)
    .eq("isArchived", true)
    .order("updatedAt", { ascending: false });

  if (error) return serverError(error.message);
  return NextResponse.json(programs);
});
