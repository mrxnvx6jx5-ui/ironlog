import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data: logs, error } = await supabase
      .from("GenerationLog")
      .select("id, createdAt, modelVersion, status, programId")
      .eq("userId", userId)
      .order("createdAt", { ascending: false })
      .limit(20);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(logs);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}