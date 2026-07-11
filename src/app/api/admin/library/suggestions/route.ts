import { getAdminStatus } from "@/lib/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";

/**
 * Gaps the AI reported (stimuli it wanted but couldn't find in the library),
 * aggregated across recent generations as suggested catalogue additions.
 */
export async function GET() {
  const status = await getAdminStatus();
  if (!status.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!status.isAllowlisted) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("GenerationLog")
    .select("gaps, createdAt")
    .order("createdAt", { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const counts = new Map<string, { text: string; count: number; lastSeen: string }>();
  for (const row of data ?? []) {
    for (const raw of (row.gaps ?? []) as string[]) {
      const text = raw.trim();
      if (!text) continue;
      const key = text.toLowerCase();
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { text, count: 1, lastSeen: row.createdAt });
    }
  }

  const suggestions = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  return NextResponse.json({ suggestions });
}
