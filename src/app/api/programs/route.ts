import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const createProgramSchema = z.object({
  name: z.string().min(1, "Program name is required").max(100),
  description: z.string().max(500).optional(),
  goal: z.string().max(200).optional(),
});

export async function GET() {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data: programs, error } = await supabase
      .from("Program")
      .select(`*, sessions:Session(*, exercises:Exercise(*))`)
      .eq("userId", userId)
      .eq("isArchived", false)
      .order("createdAt", { ascending: false });

    if (error) {
      console.error("GET /api/programs error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Ephemeral (mid-workout-added) exercises aren't part of the template.
    for (const p of (programs ?? []) as Array<{ sessions?: Array<{ exercises?: Array<{ ephemeral?: boolean }> }> }>) {
      for (const sess of p.sessions ?? []) {
        if (Array.isArray(sess.exercises)) sess.exercises = sess.exercises.filter((e) => !e.ephemeral);
      }
    }

    return NextResponse.json(programs);
  } catch (error) {
    console.error("GET /api/programs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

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
        userId: userId,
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