/**
 * Apply a backup produced by scripts/backup-supabase.ts back into Supabase.
 *
 * Upserts every row of every table, in the FK-dependency order exported
 * from scripts/backup-supabase.ts (parents before children — a SetLog row
 * can't be inserted before the Exercise and WorkoutLog it points at exist).
 *
 * This is NOT a full wipe-and-replace. It does not delete anything. A row
 * that exists in the target database now but isn't in the backup is left
 * exactly where it is — this restores data that was lost or corrupted, it
 * doesn't roll the whole database back to the backup's exact state. If you
 * need that, you'd additionally need to decide what to delete, which this
 * deliberately leaves to a human rather than guessing.
 *
 * Always invoked by scripts/restore-supabase-backup.sh, never directly —
 * that wrapper decrypts the backup and makes you type the target host name
 * back before this ever runs. Called directly, this script still writes
 * data: there is no further confirmation gate at this layer.
 *
 * Usage:
 *   npx tsx scripts/restore-supabase-backup.ts <decrypted-backup.json>
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the
 * environment, pointed at the database you actually want to write into.
 */

import { readFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";
import { TABLES } from "./backup-supabase";

const inPath = process.argv[2];
if (!inPath) {
  console.error("Usage: npx tsx scripts/restore-supabase-backup.ts <decrypted-backup.json>");
  process.exit(1);
}

type Backup = { format: string; exportedAt: string; tables: Record<string, Record<string, unknown>[]> };

async function main() {
  const backup = JSON.parse(readFileSync(inPath, "utf8")) as Backup;
  if (backup.format !== "ironlog-logical-backup-v1") {
    throw new Error(`Unrecognised backup format: ${backup.format}`);
  }
  console.error(`Restoring backup from ${backup.exportedAt}`);

  const db = createAdminClient();
  const batchSize = 500;

  for (const table of TABLES) {
    const rows = backup.tables[table] ?? [];
    if (rows.length === 0) {
      console.error(`  ${table.padEnd(20)} 0 rows — skipped`);
      continue;
    }
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const { error } = await db.from(table).upsert(batch, { onConflict: "id" });
      if (error) throw new Error(`${table} (rows ${i}-${i + batch.length}): ${error.message}`);
    }
    console.error(`  ${table.padEnd(20)} ${rows.length} rows upserted`);
  }

  console.error("Done. Run scripts/verify-history.ts to confirm what landed.");
}

main().catch((e) => {
  console.error("[restore-supabase-backup] failed:", e);
  process.exit(1);
});
