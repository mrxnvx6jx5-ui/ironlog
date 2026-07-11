import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

/**
 * Root route. Send people into the app: signed-in users to their calendar
 * (the dashboard layout then gates on onboarding), everyone else to sign-in.
 */
export default async function Home() {
  const { userId } = await auth();
  redirect(userId ? "/programs" : "/login");
}
