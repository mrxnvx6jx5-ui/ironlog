import { NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { z } from "zod";
import { adminRoute } from "@/lib/admin/route";
import { parseBody, serverError } from "@/lib/api-route";

export const GET = adminRoute(async ({ db }) => {
  // Users live in Clerk (the identity provider); newest-first by default.
  const clerk = await clerkClient();
  const { data: clerkUsers } = await clerk.users.getUserList({ limit: 200 });

  // Enrich with onboarding state from UserPreferences (one query, mapped by userId).
  const { data: prefs } = await db
    .from("UserPreferences")
    .select("userId, onboardingCompletedAt, primaryGoal, experienceLevel");
  const prefsByUser = new Map((prefs ?? []).map((p) => [p.userId, p]));

  const users = clerkUsers.map((u) => {
    const p = prefsByUser.get(u.id);
    return {
      id: u.id,
      email: u.primaryEmailAddress?.emailAddress ?? null,
      createdAt: new Date(u.createdAt).toISOString(),
      lastSignInAt: u.lastSignInAt ? new Date(u.lastSignInAt).toISOString() : null,
      onboardingCompletedAt: p?.onboardingCompletedAt ?? null,
      primaryGoal: p?.primaryGoal ?? null,
      experienceLevel: p?.experienceLevel ?? null,
    };
  });

  return NextResponse.json({ users });
});

const deleteSchema = z.object({ userId: z.string().min(1) });

export const DELETE = adminRoute(async ({ db, request }) => {
  const body = await parseBody(request, deleteSchema, "Invalid request");
  if (!body.ok) return body.response;

  // Remove the Clerk identity first (revokes sign-in), then the app-side row.
  // Deleting public."User" cascades to programs, feedback, preferences, etc.
  const clerk = await clerkClient();
  await clerk.users.deleteUser(body.data.userId);

  const { error: rowError } = await db.from("User").delete().eq("id", body.data.userId);
  if (rowError) return serverError(rowError.message);

  return NextResponse.json({ deleted: true });
});
