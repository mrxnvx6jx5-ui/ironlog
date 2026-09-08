import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";

/**
 * The gate every dashboard page passes through: signed in, and past onboarding.
 *
 * The onboarding check used to be a Supabase round trip on every navigation —
 * ~250ms in front of every screen, for a question whose answer changes once in
 * an athlete's life. `onboardingCompletedAt` is only ever set, never cleared
 * (see /api/onboarding), so a positive answer is remembered for the life of the
 * server instance and never asked again.
 *
 * Only the positive is remembered. Someone part-way through onboarding is
 * re-checked on every navigation, so the moment they finish they're let
 * through — the cache can't strand anyone on the onboarding screen.
 *
 * Deliberately not `unstable_cache`: Next 16 deprecates it in favour of the
 * `use cache` directive, which needs Cache Components turned on for the whole
 * app. A Set is the smaller thing to be right about.
 */
const onboarded = new Set<string>();

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId } = await auth();

  if (!userId) {
    redirect("/login");
  }

  if (!onboarded.has(userId)) {
    const supabase = createAdminClient();
    const { data: preferences } = await supabase
      .from("UserPreferences")
      .select("onboardingCompletedAt")
      .eq("userId", userId)
      .maybeSingle();

    if (!preferences?.onboardingCompletedAt) {
      redirect("/onboarding");
    }
    onboarded.add(userId);
  }

  return <>{children}</>;
}
