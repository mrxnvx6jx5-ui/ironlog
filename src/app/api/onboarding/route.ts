import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { preferencesSchema } from "@/lib/onboarding/schema";
import { authedRoute, parseBody, serverError } from "@/lib/api-route";

export const GET = authedRoute(async ({ userId, db }) => {
  const { data: preferences } = await db
    .from("UserPreferences")
    .select("*")
    .eq("userId", userId)
    .maybeSingle();

  return NextResponse.json({ preferences: preferences ?? null });
});

export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, preferencesSchema, "Invalid preferences");
  if (!body.ok) return body.response;

  // With Clerk as the identity provider there is no Supabase auth trigger to
  // create the app-side row, so onboarding is what provisions public.User.
  // Surface any failure here — a missing User row breaks the UserPreferences
  // foreign key below.
  const email = (await currentUser())?.primaryEmailAddress?.emailAddress ?? null;
  const { error: userError } = await db
    .from("User")
    .upsert({ id: userId, email }, { onConflict: "id" });
  if (userError) return serverError(userError.message);

  const { data: preferences, error } = await db
    .from("UserPreferences")
    .upsert(
      {
        userId,
        ...body.data,
        onboardingCompletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { onConflict: "userId" },
    )
    .select()
    .single();

  if (error) return serverError(error.message);
  return NextResponse.json({ preferences }, { status: 201 });
});
