import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const error = requestUrl.searchParams.get("error");
  const origin = requestUrl.origin;

  if (error) {
    console.error("Auth callback error:", error, requestUrl.searchParams.get("error_description"));
    return NextResponse.redirect(`${origin}/login?error=${error}`);
  }

  if (code) {
    try {
      const supabase = await createClient();
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        console.error("Session exchange error:", exchangeError.message);
        return NextResponse.redirect(`${origin}/login?error=session_exchange_failed`);
      }
    } catch (e) {
      console.error("Callback exception:", e);
      return NextResponse.redirect(`${origin}/login?error=callback_exception`);
    }
  }

  return NextResponse.redirect(`${origin}/programs`);
}