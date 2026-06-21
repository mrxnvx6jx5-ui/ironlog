import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { z } from "zod";

const createProgramSchema = z.object({
  name: z.string().min(1, "Program name is required").max(100),
  description: z.string().max(500).optional(),
  goal: z.string().max(200).optional(),
});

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
      .eq("isArchived", false)
      .order("createdAt", { ascending: false });

    if (error) {
      console.error("GET /api/programs error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(programs);
  } catch (error) {
    console.error("GET /api/programs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = createProgramSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 422 }
      );
    }

    const { data: program, error } = await supabase
      .from("Program")
      .insert({
        userId: user.id,
        name: result.data.name,
        description: result.data.description ?? null,
        goal: result.data.goal ?? null,
        isActive: false,
      })
      .select()
      .single();

    if (error) {
      console.error("POST /api/programs error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(program, { status: 201 });
  } catch (error) {
    console.error("POST /api/programs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}