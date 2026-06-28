import { createClient } from "@/lib/supabase/server";
import { isAdminEmail, setElevationCookie } from "@/lib/admin/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const bodySchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("email"), token: z.string().min(4) }),
  z.object({ method: z.literal("totp"), factorId: z.string().min(1), code: z.string().min(6) }),
]);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isAdminEmail(user.email)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    if (parsed.data.method === "email") {
      // The admin is already signed in; re-verifying an email OTP proves they
      // still control the admin inbox before we grant the elevation cookie.
      const { error } = await supabase.auth.verifyOtp({
        type: "email",
        token: parsed.data.token,
        email: user.email!,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 401 });
      }
    } else {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: parsed.data.factorId,
        code: parsed.data.code,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 401 });
      }
    }

    await setElevationCookie(user.id);
    return NextResponse.json({ elevated: true });
  } catch (error) {
    console.error("POST /api/admin/elevate error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
