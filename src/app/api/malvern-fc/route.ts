import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";
import { EMPTY_MALVERN_FC, normaliseMalvernFcSections, type MalvernFcContent } from "@/lib/malvern-fc";

/**
 * The current Malvern FC session — the same content for every signed-in
 * athlete, read-only. See lib/malvern-fc.ts and prisma/schema.prisma's
 * MalvernFcSession for why there's exactly one row and no per-user anything.
 */
export const GET = authedRoute(async ({ db }) => {
  const { data, error } = await db
    .from("MalvernFcSession")
    .select(`"weekLabel", notes, sections, "updatedAt"`)
    .eq("id", "current")
    .maybeSingle();
  if (error) return serverError(error.message);
  if (!data) return NextResponse.json(EMPTY_MALVERN_FC);

  const content: MalvernFcContent = {
    weekLabel: data.weekLabel ?? null,
    notes: data.notes ?? null,
    sections: normaliseMalvernFcSections(data.sections),
    updatedAt: data.updatedAt ?? null,
  };
  return NextResponse.json(content);
});
