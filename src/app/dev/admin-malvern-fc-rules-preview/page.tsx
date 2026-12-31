"use client";

import { notFound } from "next/navigation";
import RulesEditor from "@/app/(admin)/admin/malvern-fc/rules/RulesEditor";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { DEV_MALVERN_FC_RULES, DEV_MALVERN_FC_VERSIONS } from "@/lib/dev/admin-malvern-fc-fixtures";

/** docs/admin-ui.md Step 3: dev-only preview of the Malvern FC rules editor,
 *  including the "Requires" checkboxes' touch target and version history. */
export default function AdminMalvernFcRulesPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  installDevFetchStub([
    exact("/api/admin/malvern-fc/rules", () => jsonResponse({ config: DEV_MALVERN_FC_RULES, version: 2 })),
    exact("/api/admin/malvern-fc/rules", (_full, init) => jsonResponse({ config: JSON.parse(init!.body as string), version: 3 }), "POST"),
    exact("/api/admin/malvern-fc/rules/versions", () => jsonResponse({ versions: DEV_MALVERN_FC_VERSIONS })),
  ]);

  return <RulesEditor />;
}
