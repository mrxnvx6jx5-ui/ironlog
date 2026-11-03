import { NextResponse } from "next/server";
import { adminRoute } from "@/lib/admin/route";
import { serverError } from "@/lib/api-route";

/**
 * The rules' version history. With no query param: the list, newest first —
 * `version`/`createdAt`/`createdBy` only, not the full `config` for every
 * row (that can get large; the admin page's "View" fetches one version's
 * full config on demand via `?version=N`, below).
 */
export const GET = adminRoute(async ({ db, request }) => {
  const versionParam = new URL(request.url).searchParams.get("version");

  if (versionParam) {
    const version = Number(versionParam);
    if (!Number.isInteger(version) || version < 1) {
      return NextResponse.json({ error: "Invalid version" }, { status: 422 });
    }
    const { data, error } = await db
      .from("MalvernFcRule")
      .select(`"version", config, "createdAt", "createdBy"`)
      .eq("version", version)
      .maybeSingle();
    if (error) return serverError(error.message);
    if (!data) return NextResponse.json({ error: "Version not found" }, { status: 404 });
    return NextResponse.json(data);
  }

  const { data, error } = await db
    .from("MalvernFcRule")
    .select(`"version", "createdAt", "createdBy"`)
    .order("version", { ascending: false });
  if (error) return serverError(error.message);
  return NextResponse.json({ versions: data ?? [] });
});
