/**
 * Free-tier Supabase backup — logical, table-by-table, over the REST API.
 *
 * NOT a pg_dump. Two things, both confirmed empirically rather than assumed,
 * rule that out for this project:
 *
 *   1. The DIRECT connection (db.<ref>.supabase.co:5432) has no IPv4 (A)
 *      record at all — `dig` confirms AAAA only. GitHub-hosted runners have
 *      no outbound IPv6, so pg_dump against it fails there with "Network is
 *      unreachable" even though it works from a machine that does have
 *      IPv6 (confirmed locally before this script existed).
 *   2. The pooler connection (DATABASE_URL, both the 6543 transaction port
 *      and a constructed 5432 session-mode attempt) rejects a raw libpq
 *      connection outright: "tenant/user ... not found" — the same
 *      rejection prisma.config.ts already documents for Prisma's own CLI
 *      tooling. Not fixable by an sslmode or port change; confirmed by
 *      trying both.
 *
 * So this goes over HTTPS instead, the same way every other script in this
 * repo already talks to the database (lib/supabase/admin.ts) — which is why
 * it works from anywhere, GitHub Actions included, with the two secrets
 * (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) that were already
 * configured for the existing malvern-fc workflows.
 *
 * What this does NOT back up: schema (table/column/constraint definitions).
 * It doesn't need to — that's prisma/schema.prisma and prisma/migrations/
 * *.sql, already in git, already versioned. This covers the actual gap on
 * the free tier, which is DATA: nothing restores it if it's lost.
 *
 * Usage:
 *   npx tsx scripts/backup-supabase.ts <output.json>
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the
 * environment (same admin client every API route uses — RLS doesn't apply,
 * this sees every user's rows).
 */

import { writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

const outPath = process.argv[2];
if (!outPath) {
  console.error("Usage: npx tsx scripts/backup-supabase.ts <output.json>");
  process.exit(1);
}

// Every table in prisma/schema.prisma, in an order that happens to also be
// FK-dependency order (parents before children) — not required for taking
// the backup, but restore-supabase-backup.ts re-inserts in exactly this
// order, so it's defined once here and imported there rather than kept in
// sync by hand in two files.
export const TABLES = [
  "User",
  "UserPreferences",
  "Program",
  "ProgramBreak",
  "LibraryExercise",
  "Session",
  "WorkoutSection",
  "ScheduledSession",
  "Exercise",
  "WorkoutLog",
  "SetLog",
  "SessionProgress",
  "TrainingFeedback",
  "GenerationLog",
  "MalvernFcSession",
  "MalvernFcRule",
] as const;

type Db = ReturnType<typeof createAdminClient>;

async function fetchAll(db: Db, table: string): Promise<Record<string, unknown>[]> {
  const pageSize = 1000;
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from(table)
      .select("*")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = (data ?? []) as Record<string, unknown>[];
    out.push(...page);
    if (page.length < pageSize) break;
  }
  return out;
}

async function main() {
  const db = createAdminClient();
  const tables: Record<string, Record<string, unknown>[]> = {};
  let totalRows = 0;

  for (const table of TABLES) {
    const rows = await fetchAll(db, table);
    tables[table] = rows;
    totalRows += rows.length;
    console.error(`  ${table.padEnd(20)} ${rows.length} rows`);
  }

  const backup = {
    // Schema-less by design — see the file header. What matters for a
    // restore is which table a row came from and its own column values.
    format: "ironlog-logical-backup-v1",
    exportedAt: new Date().toISOString(),
    tables,
  };

  writeFileSync(outPath, JSON.stringify(backup));
  console.error(`Wrote ${totalRows} rows across ${TABLES.length} tables to ${outPath}`);
}

main().catch((e) => {
  console.error("[backup-supabase] failed:", e);
  process.exit(1);
});
