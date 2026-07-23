import { NextResponse } from "next/server";
import { z } from "zod";
import { authed } from "@/lib/api-auth";
import { checkEntitlement } from "@/lib/entitlements/checkEntitlement";

// Minimal for now — accepts a `programId` string. Expand as generation inputs
// grow (goal, weeks, focus, speed, ...).
const generateSchema = z.object({
  programId: z.string().min(1),
});

/**
 * TODO: placeholder — returns a hardcoded draft so the flow is exercisable
 * before the Anthropic API is wired in. Replace with the real generation.
 * `userId` is threaded through so the real implementation can scope the draft
 * (and its persistence) to the authenticated user.
 */
async function generateProgram(
  userId: string,
  input: z.infer<typeof generateSchema>,
) {
  void userId;
  return {
    status: "draft" as const,
    programId: input.programId,
    name: "Placeholder training block",
    description: "Stub draft — the AI coach will replace this.",
    sessions: [] as unknown[],
  };
}

export async function POST(request: Request) {
  try {
    // (a) Authenticated user, server-side. `userId` comes from the session,
    //     never the request body. No user → 401.
    const { error: authError, userId } = await authed();
    if (authError) return authError;

    // (b) Validate the request body.
    const parsed = generateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.flatten() },
        { status: 422 },
      );
    }

    // (c) Entitlement gate. All gating logic lives in checkEntitlement — this
    //     route never inlines payment/permission checks. 402 (not 403) keeps
    //     the payment case semantically distinct from an auth/permission fail.
    const entitlement = await checkEntitlement(userId, "generate_program");
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason ?? "Payment required" },
        { status: 402 },
      );
    }

    // (d) Only if allowed → generate.
    const draft = await generateProgram(userId, parsed.data);
    return NextResponse.json(draft);
  } catch (error) {
    console.error("POST /api/generate error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
