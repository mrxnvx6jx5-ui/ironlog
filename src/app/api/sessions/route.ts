import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const createSessionSchema = z.object({
  programId: z.string().uuid().optional(),
  freestyle: z.boolean().optional(),
  name: z.string().min(1).max(100),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  order: z.number().int().default(0),
});

export async function POST(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const body = await request.json();
    const result = createSessionSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid input", details: result.error.flatten() }, { status: 422 });
    }

    // Freestyle session: owned directly by the user, no program.
    if (result.data.freestyle || !result.data.programId) {
      const { data: session, error } = await supabase
        .from("Session")
        .insert({ userId: userId, isFreestyle: true, name: result.data.name, order: result.data.order })
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json(session, { status: 201 });
    }

    // Program session: verify the program belongs to the user.
    const { data: program } = await supabase
      .from("Program")
      .select("id")
      .eq("id", result.data.programId)
      .eq("userId", userId)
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
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}