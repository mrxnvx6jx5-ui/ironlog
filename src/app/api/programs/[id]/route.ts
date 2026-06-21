import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { z } from "zod";

const patchSchema = z.object({
  action: z.enum(["activate", "complete", "archive", "restore"]),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const result = patchSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid action" }, { status: 422 });
    }

    const { data: existing } = await supabase
      .from("Program")
      .select("id, isActive, isArchived")
      .eq("id", id)
      .eq("userId", user.id)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    switch (result.data.action) {
      case "activate":
        updates.isActive = true;
        updates.isArchived = false;
        updates.completedAt = null;
        break;
      case "complete":
        updates.isActive = false;
        updates.completedAt = new Date().toISOString();
        break;
      case "archive":
        updates.isActive = false;
        updates.isArchived = true;
        break;
      case "restore":
        updates.isArchived = false;
        updates.isActive = false;
        break;
    }

    const { data: program, error } = await supabase
      .from("Program")
      .update(updates)
      .eq("id", id)
      .eq("userId", user.id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(program);
  } catch (error) {
    console.error("PATCH /api/programs/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const { data: program } = await supabase
      .from("Program")
      .select("id")
      .eq("id", id)
      .eq("userId", user.id)
      .single();

    if (!program) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Get session IDs so we can manually cascade WorkoutLogs
    const { data: sessions } = await supabase
      .from("Session")
      .select("id")
      .eq("programId", id);

    const sessionIds = sessions?.map((s) => s.id) ?? [];

    // Delete WorkoutLogs (SetLogs cascade from WorkoutLog automatically)
    if (sessionIds.length > 0) {
      await supabase.from("WorkoutLog").delete().in("sessionId", sessionIds);
    }

    // Delete Program — Sessions and Exercises cascade via DB constraints
    const { error } = await supabase
      .from("Program")
      .delete()
      .eq("id", id)
      .eq("userId", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("DELETE /api/programs/[id] error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
