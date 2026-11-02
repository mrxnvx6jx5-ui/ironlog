import { NextResponse } from "next/server";
import { z } from "zod";
import { adminRoute } from "@/lib/admin/route";
import { parseBody, serverError } from "@/lib/api-route";
import { EMPTY_MALVERN_FC, normaliseMalvernFcSections, type MalvernFcContent } from "@/lib/malvern-fc";

/**
 * Admin read/write of the one shared Malvern FC session. PUT fully replaces
 * the content — there's one row, published fresh each week, not edited
 * field-by-field (see MalvernFcSession's own doc-comment for why there's no
 * history of past weeks to merge against).
 */
export const GET = adminRoute(async ({ db }) => {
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

const exerciseSchema = z.object({
  name: z.string().max(100),
  sets: z.string().max(20).default(""),
  reps: z.string().max(40).default(""),
  notes: z.string().max(300).default(""),
});
const sectionSchema = z.object({
  name: z.string().max(60),
  exercises: z.array(exerciseSchema).max(20),
});
const putSchema = z.object({
  weekLabel: z.string().max(80).nullable(),
  notes: z.string().max(2000).nullable(),
  sections: z.array(sectionSchema).max(12),
});

export const PUT = adminRoute(async ({ db, request }) => {
  const body = await parseBody(request, putSchema, "Invalid Malvern FC content");
  if (!body.ok) return body.response;

  const { data, error } = await db
    .from("MalvernFcSession")
    .upsert({
      id: "current",
      weekLabel: body.data.weekLabel?.trim() || null,
      notes: body.data.notes?.trim() || null,
      sections: body.data.sections,
      // Not `@updatedAt` in the schema — this write goes through the
      // Supabase client, not Prisma Client, so nothing sets this but us.
      updatedAt: new Date().toISOString(),
    })
    .select(`"weekLabel", notes, sections, "updatedAt"`)
    .single();
  if (error) return serverError(error.message);

  const content: MalvernFcContent = {
    weekLabel: data.weekLabel ?? null,
    notes: data.notes ?? null,
    sections: normaliseMalvernFcSections(data.sections),
    updatedAt: data.updatedAt ?? null,
  };
  return NextResponse.json(content);
});
