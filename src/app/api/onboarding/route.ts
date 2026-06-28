import { createClient } from "@/lib/supabase/server";
import { preferencesSchema } from "@/lib/onboarding/schema";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: preferences } = await supabase
      .from("UserPreferences")
      .select("*")
      .eq("userId", user.id)
      .maybeSingle();

    return NextResponse.json({ preferences: preferences ?? null });
  } catch (error) {
    console.error("GET /api/onboarding error:", error);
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
    const result = preferencesSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid preferences", issues: result.error.flatten() },
        { status: 422 }
      );
    }

    // Defensive: guarantee a public.User row exists even if the auth trigger
    // hasn't run (e.g. local DBs provisioned before the trigger was added).
    await supabase
      .from("User")
      .upsert({ id: user.id, email: user.email }, { onConflict: "id", ignoreDuplicates: true });

    const { data: preferences, error } = await supabase
      .from("UserPreferences")
      .upsert(
        {
          userId: user.id,
          ...result.data,
          onboardingCompletedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { onConflict: "userId" }
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ preferences }, { status: 201 });
  } catch (error) {
    console.error("POST /api/onboarding error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
