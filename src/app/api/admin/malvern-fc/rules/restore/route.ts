import { NextResponse } from "next/server";
import { z } from "zod";
import { adminRoute } from "@/lib/admin/route";
import { parseBody, serverError } from "@/lib/api-route";
import { malvernFcRulesConfigSchema } from "@/lib/malvern-fc-rules";

const restoreSchema = z.object({ version: z.number().int().min(1) });

/**
 * "Restore" an old version — reads its `config` and inserts it as a brand
 * NEW version at `highest + 1`. Never touches the row being restored from:
 * this is append-only the same way every other save is, so the version
 * history stays a true, un-rewritten record of what the rules actually
 * were at each point, including the restore itself.
 */
export const POST = adminRoute(async ({ db, request, admin }) => {
  const body = await parseBody(request, restoreSchema, "A version number is required");
  if (!body.ok) return body.response;

  const { data: toRestore, error: readError } = await db
    .from("MalvernFcRule")
    .select("config")
    .eq("version", body.data.version)
    .maybeSingle();
  if (readError) return serverError(readError.message);
  if (!toRestore) return NextResponse.json({ error: "Version not found" }, { status: 404 });

  // Re-validate rather than trust the stored row blindly — an equipment id
  // a later edit removed could still be referenced by an older version's
  // `requires`, and that should fail loudly here, not get silently restored.
  const revalidated = malvernFcRulesConfigSchema.safeParse(toRestore.config);
  if (!revalidated.success) {
    return NextResponse.json(
      { error: "That version no longer validates against the current rules schema", details: revalidated.error.flatten() },
      { status: 422 },
    );
  }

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
    .insert({ version: nextVersion, config: revalidated.data, createdBy: admin.email ?? admin.id })
    .select(`"version", config, "createdAt", "createdBy"`)
    .single();
  if (error) return serverError(error.message);
  return NextResponse.json(data, { status: 201 });
});
