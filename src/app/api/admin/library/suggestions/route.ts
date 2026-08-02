import { NextResponse } from "next/server";
import { adminRoute } from "@/lib/admin/route";
import { serverError } from "@/lib/api-route";

/**
 * Gaps the AI reported (stimuli it wanted but couldn't find in the library),
 * aggregated across recent generations as suggested catalogue additions.
 */
export const GET = adminRoute(async ({ db }) => {
  const { data, error } = await db
    .from("GenerationLog")
    .select("gaps, createdAt")
    .order("createdAt", { ascending: false })
    .limit(200);
  if (error) return serverError(error.message);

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
});
