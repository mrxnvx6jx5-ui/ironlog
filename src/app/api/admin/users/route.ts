import { getAdminStatus } from "@/lib/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { z } from "zod";

type Guard = { error: NextResponse; userId: null } | { error: null; userId: string };

/** Guard: only an allowlisted admin with a valid elevation cookie may proceed. */
async function requireElevatedAdmin(): Promise<Guard> {
  const status = await getAdminStatus();
  if (!status.user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }), userId: null };
  }
  if (!status.isAllowlisted) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }), userId: null };
  }
  if (!status.isElevated) {
    return { error: NextResponse.json({ error: "Elevation required" }, { status: 403 }), userId: null };
  }
  return { error: null, userId: status.user.id };
}

export async function GET() {
  try {
    const guard = await requireElevatedAdmin();
    if (guard.error) return guard.error;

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
    const guard = await requireElevatedAdmin();
    if (guard.error) return guard.error;

    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }
    const { userId } = parsed.data;

    if (userId === guard.userId) {
      return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
    }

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
