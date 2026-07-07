import { authed } from "@/lib/api-auth";
import { currentUser } from "@clerk/nextjs/server";
import { preferencesSchema } from "@/lib/onboarding/schema";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data: preferences } = await supabase
      .from("UserPreferences")
      .select("*")
      .eq("userId", userId)
      .maybeSingle();

    return NextResponse.json({ preferences: preferences ?? null });
  } catch (error) {
    console.error("GET /api/onboarding error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const body = await request.json();
    const result = preferencesSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid preferences", issues: result.error.flatten() },
        { status: 422 }
      );
    }

    // With Clerk as the identity provider there is no Supabase auth trigger to
    // create the app-side row, so onboarding is what provisions public.User.
    // Surface any failure here — a missing User row breaks the UserPreferences
    // foreign key below.
    const email = (await currentUser())?.primaryEmailAddress?.emailAddress ?? null;
    const { error: userError } = await supabase
      .from("User")
      .upsert({ id: userId, email }, { onConflict: "id" });
    if (userError) {
      return NextResponse.json({ error: userError.message }, { status: 500 });
    }

    const { data: preferences, error } = await supabase
      .from("UserPreferences")
      .upsert(
        {
          userId: userId,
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
