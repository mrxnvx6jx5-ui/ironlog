import { auth } from "@clerk/nextjs/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId } = await auth();

  if (!userId) {
    redirect("/login");
  }

  const supabase = createAdminClient();
  const { data: preferences } = await supabase
    .from("UserPreferences")
    .select("onboardingCompletedAt")
    .eq("userId", userId)
    .maybeSingle();

  if (!preferences?.onboardingCompletedAt) {
    redirect("/onboarding");
  }

  return <>{children}</>;
}
