import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: preferences } = await supabase
    .from("UserPreferences")
    .select("onboardingCompletedAt")
    .eq("userId", user.id)
    .maybeSingle();

  if (!preferences?.onboardingCompletedAt) {
    redirect("/onboarding");
  }

  return <>{children}</>;
}
