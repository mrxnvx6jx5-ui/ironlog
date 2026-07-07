import { getAdminStatus } from "@/lib/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { z } from "zod";

/** Guard: only an allowlisted, signed-in Clerk admin may proceed. */
async function requireAdmin(): Promise<NextResponse | null> {
  const status = await getAdminStatus();
  if (!status.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!status.isAllowlisted) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function GET() {
  try {
    const denied = await requireAdmin();
    if (denied) return denied;

    // Users live in Clerk (the identity provider); newest-first by default.
    const clerk = await clerkClient();
    const { data: clerkUsers } = await clerk.users.getUserList({ limit: 200 });

    // Enrich with onboarding state from UserPreferences (one query, mapped by userId).
    const admin = createAdminClient();
    const { data: prefs } = await admin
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
  } catch (error) {
    console.error("GET /api/admin/users error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const deleteSchema = z.object({ userId: z.string().min(1) });

export async function DELETE(request: Request) {
  try {
    const denied = await requireAdmin();
    if (denied) return denied;

    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }
    const { userId } = parsed.data;

    // Remove the Clerk identity first (revokes sign-in), then the app-side row.
    // Deleting public."User" cascades to programs, feedback, preferences, etc.
    const clerk = await clerkClient();
    await clerk.users.deleteUser(userId);

    const admin = createAdminClient();
    const { error: rowError } = await admin.from("User").delete().eq("id", userId);
    if (rowError) {
      return NextResponse.json({ error: rowError.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/admin/users error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
