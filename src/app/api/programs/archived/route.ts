import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data: programs, error } = await supabase
      .from("Program")
      .select(`*, sessions:Session(*, exercises:Exercise(*))`)
      .eq("userId", userId)
      .eq("isArchived", true)
      .order("updatedAt", { ascending: false });

    if (error) {
      console.error("GET /api/programs/archived error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(programs);
  } catch (error) {
    console.error("GET /api/programs/archived error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
