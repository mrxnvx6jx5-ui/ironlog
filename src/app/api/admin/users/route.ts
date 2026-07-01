import { getAdminStatus } from "@/lib/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";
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

    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Enrich with onboarding state from UserPreferences (one query, mapped by userId).
    const { data: prefs } = await admin
      .from("UserPreferences")
      .select("userId, onboardingCompletedAt, primaryGoal, experienceLevel");
    const prefsByUser = new Map(
      (prefs ?? []).map((p) => [p.userId, p]),
    );

    const users = data.users.map((u) => {
      const p = prefsByUser.get(u.id);
      return {
        id: u.id,
        email: u.email ?? null,
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at ?? null,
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

const deleteSchema = z.object({ userId: z.string().uuid() });

export async function DELETE(request: Request) {
  try {
    const denied = await requireAdmin();
    if (denied) return denied;

    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }
    const { userId } = parsed.data;

    const admin = createAdminClient();

    // Remove the auth identity first (revokes sign-in), then the app-side row.
    // Deleting public."User" cascades to programs, feedback, preferences, etc.
    const { error: authError } = await admin.auth.admin.deleteUser(userId);
    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 500 });
    }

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
