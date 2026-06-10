import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { z } from "zod";

const createSessionSchema = z.object({
  programId: z.string().uuid(),
  name: z.string().min(1).max(100),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  order: z.number().int().default(0),
});

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = createSessionSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid input", details: result.error.flatten() }, { status: 422 });
    }

    // Verify program belongs to user
    const { data: program } = await supabase
      .from("Program")
      .select("id")
      .eq("id", result.data.programId)
      .eq("userId", user.id)
      .single();

    if (!program) {
      return NextResponse.json({ error: "Program not found" }, { status: 404 });
    }

    const { data: session, error } = await supabase
      .from("Session")
      .insert({
        programId: result.data.programId,
        name: result.data.name,
        dayOfWeek: result.data.dayOfWeek ?? null,
        order: result.data.order,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(session, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}