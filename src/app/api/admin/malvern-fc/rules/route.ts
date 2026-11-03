import { NextResponse } from "next/server";
import { adminRoute } from "@/lib/admin/route";
import { checkRulesReadAuth } from "@/lib/admin/rules-read-auth";
import { parseBody, serverError } from "@/lib/api-route";
import { createAdminClient } from "@/lib/supabase/admin";
import { malvernFcRulesConfigSchema } from "@/lib/malvern-fc-rules";

/**
 * The Malvern FC generation rules — read by the admin page AND by the
 * weekly generation workflow (scripts/malvern-fc/fetch-rules.ts, from a
 * GitHub Actions runner with no Clerk session — see checkRulesReadAuth for
 * why GET alone accepts a bearer token).
 *
 * Append-only: POST always inserts a new row at `highest version + 1`. It
 * never UPDATEs or DELETEs — see MalvernFcRule's own doc-comment in
 * prisma/schema.prisma for why.
 */
export async function GET(request: Request) {
  const auth = await checkRulesReadAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.status === 401 ? "Unauthorized" : "Forbidden" }, { status: auth.status });
  }

  const db = createAdminClient();
  const { data, error } = await db
    .from("MalvernFcRule")
    .select(`"version", config, "createdAt", "createdBy"`)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return serverError(error.message);
  if (!data) return NextResponse.json({ error: "No rules have been saved yet" }, { status: 404 });
  return NextResponse.json(data);
}

export const POST = adminRoute(async ({ db, request, admin }) => {
  const body = await parseBody(request, malvernFcRulesConfigSchema, "Invalid rules config");
  if (!body.ok) return body.response;

  const { data: latest, error: latestError } = await db
    .from("MalvernFcRule")
    .select("version")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) return serverError(latestError.message);

  const nextVersion = (latest?.version ?? 0) + 1;
  const { data, error } = await db
    .from("MalvernFcRule")
    .insert({ version: nextVersion, config: body.data, createdBy: admin.email ?? admin.id })
    .select(`"version", config, "createdAt", "createdBy"`)
    .single();
  if (error) return serverError(error.message);
  return NextResponse.json(data, { status: 201 });
});
