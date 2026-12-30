import { NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { z } from "zod";
import { adminRoute } from "@/lib/admin/route";
import { badRequest, parseBody, serverError } from "@/lib/api-route";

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

/** True for a Clerk "resource not found" response — the shape a previous,
 *  half-finished delete attempt leaves behind: the sign-in account is
 *  already gone but the training data isn't (docs/admin-ui.md finding #13).
 *  Duck-typed rather than importing `isClerkAPIResponseError` from
 *  `@clerk/backend` directly — this app only depends on `@clerk/nextjs`. */
function isMissingClerkUser(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { status?: unknown }).status === 404;
}

export const DELETE = adminRoute(async ({ db, request, admin }) => {
  const body = await parseBody(request, deleteSchema, "Invalid request");
  if (!body.ok) return body.response;

  // docs/admin-ui.md finding #12: nothing stopped an admin deleting their own
  // account. There's no screen left to retry from afterwards.
  if (body.data.userId === admin.id) {
    return badRequest("You can't delete your own account.", 400);
  }

  // Remove the Clerk identity first (revokes sign-in), then the app-side row.
  // Deleting public."User" cascades to programs, feedback, preferences, etc.
  // A 404 here means a previous attempt already removed the Clerk side — a
  // half-finished delete (finding #13) — and the retry must still go on to
  // clear the training data rather than fail again on the part that's
  // already done. Any other Clerk failure still stops the whole thing: the
  // training data must not be deleted while sign-in is left in an unknown state.
  const clerk = await clerkClient();
  try {
    await clerk.users.deleteUser(body.data.userId);
  } catch (err) {
    if (!isMissingClerkUser(err)) {
      return serverError(err instanceof Error ? err.message : "Could not delete the sign-in account.");
    }
  }

  const { error: rowError } = await db.from("User").delete().eq("id", body.data.userId);
  if (rowError) return serverError(rowError.message);

  return NextResponse.json({ deleted: true });
});
