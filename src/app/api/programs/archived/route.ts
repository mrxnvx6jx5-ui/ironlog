import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: programs, error } = await supabase
      .from("Program")
      .select(`*, sessions:Session(*, exercises:Exercise(*))`)
      .eq("userId", user.id)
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
