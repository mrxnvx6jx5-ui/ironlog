/**
 * Exercise overhaul Step 5 item 1-2 (docs/exercise-overhaul.md): audits
 * every video reference on active LibraryExercise rows (isArchived = false)
 * against YouTube's oEmbed endpoint (no API key needed — a GET on
 * youtube.com/oembed?url=...&format=json, 200 if the video is public and
 * embeddable, an error status otherwise).
 *
 * Read-only: makes no database writes, writes only docs/video-audit.csv.
 *
 * status values:
 *   - ok          — oEmbed succeeded; video_title is its returned title
 *   - unavailable — oEmbed failed (private, deleted, region-blocked, etc.)
 *   - no_video    — videoUrl is null, or isn't a parseable YouTube URL
 *     (not in the doc's own two-value list, which describes the oEmbed
 *     check's two outcomes — this third bucket is for rows with nothing to
 *     check at all, so the CSV covers every active exercise, not just the
 *     74 that have a video set)
 *
 * Likely-mismatch flag (item 2): the exercise name's own significant words
 * (3+ letters, so "a"/"to"/"of" don't count) don't mostly appear in the
 * video's title — catches the exact failure mode the doc calls out: an
 * exercise renamed in Step 1's "become" still carrying its PRE-rename
 * video, which was titled for a different exercise. legacy_name is in the
 * CSV for exactly this: a flagged row's video often matches *legacy_name*
 * even though it no longer matches *name*.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/video-audit.ts
 */
import { writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";
import { youTubeId } from "@/lib/workout/session-view";

const OUTPUT_PATH = "docs/video-audit.csv";
const CONCURRENCY = 8;

type LibraryRow = { id: string; name: string; legacyName: string | null; videoUrl: string | null };
type AuditRow = {
  id: string;
  name: string;
  legacyName: string | null;
  videoId: string | null;
  status: "ok" | "unavailable" | "no_video";
  videoTitle: string | null;
  flagged: boolean;
};

function csvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function significantWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/** True if the video title doesn't contain MOST of the exercise name's own
 *  significant words — a real mismatch, not just a title that also has
 *  "with dumbbell" or "tutorial" tacked on. */
function looksMismatched(exerciseName: string, videoTitle: string): boolean {
  const words = significantWords(exerciseName);
  if (words.length === 0) return false;
  const titleNorm = videoTitle.toLowerCase();
  const present = words.filter((w) => titleNorm.includes(w));
  return present.length / words.length < 0.5;
}

async function fetchOembed(videoId: string): Promise<{ ok: boolean; title: string | null }> {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
  try {
    const res = await fetch(url);
    if (!res.ok) return { ok: false, title: null };
    const data = (await res.json()) as { title?: string };
    return { ok: true, title: data.title ?? null };
  } catch {
    return { ok: false, title: null };
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function main() {
  const db = createAdminClient();
  const { data, error } = await db
    .from("LibraryExercise")
    .select("id, name, legacyName, videoUrl")
    .eq("isArchived", false)
    .order("name", { ascending: true });
  if (error) throw new Error(`LibraryExercise: ${error.message}`);
  const rows = (data ?? []) as LibraryRow[];

  const withVideo = rows.filter((r) => r.videoUrl && youTubeId(r.videoUrl));
  console.log(`${rows.length} active exercises, ${withVideo.length} with a parseable YouTube video reference. Checking oEmbed...`);

  const checked = await mapWithConcurrency(withVideo, CONCURRENCY, async (r) => {
    const videoId = youTubeId(r.videoUrl)!;
    const { ok, title } = await fetchOembed(videoId);
    return { row: r, videoId, ok, title };
  });
  const checkedById = new Map(checked.map((c) => [c.row.id, c]));

  const auditRows: AuditRow[] = rows.map((r) => {
    const checkedRow = checkedById.get(r.id);
    if (!checkedRow) {
      return { id: r.id, name: r.name, legacyName: r.legacyName, videoId: null, status: "no_video", videoTitle: null, flagged: false };
    }
    if (!checkedRow.ok) {
      return { id: r.id, name: r.name, legacyName: r.legacyName, videoId: checkedRow.videoId, status: "unavailable", videoTitle: null, flagged: false };
    }
    const flagged = looksMismatched(r.name, checkedRow.title ?? "");
    return { id: r.id, name: r.name, legacyName: r.legacyName, videoId: checkedRow.videoId, status: "ok", videoTitle: checkedRow.title, flagged };
  });

  const header = "exercise_id,name,legacy_name,video_id,status,video_title";
  const lines = auditRows.map((r) =>
    [csvField(r.id), csvField(r.name), csvField(r.legacyName), csvField(r.videoId), r.status, csvField(r.videoTitle)].join(","),
  );
  writeFileSync(OUTPUT_PATH, [header, ...lines].join("\n") + "\n");

  const ok = auditRows.filter((r) => r.status === "ok");
  const unavailable = auditRows.filter((r) => r.status === "unavailable");
  const noVideo = auditRows.filter((r) => r.status === "no_video");
  const flagged = auditRows.filter((r) => r.flagged);

  console.log("");
  console.log("COUNTS");
  console.log("-".repeat(60));
  console.log(`  ok:          ${ok.length}`);
  console.log(`  unavailable: ${unavailable.length}`);
  console.log(`  no_video:    ${noVideo.length}`);
  console.log(`  flagged (likely mismatch, within "ok"): ${flagged.length}`);

  if (unavailable.length > 0) {
    console.log("");
    console.log(`UNAVAILABLE (${unavailable.length})`);
    console.log("-".repeat(60));
    for (const r of unavailable) console.log(`  [${r.videoId}] ${r.name}${r.legacyName ? ` (was: ${r.legacyName})` : ""}`);
  }

  if (flagged.length > 0) {
    console.log("");
    console.log(`FLAGGED — LIKELY MISMATCH (${flagged.length})`);
    console.log("-".repeat(60));
    for (const r of flagged) console.log(`  ${r.name}${r.legacyName ? ` (was: ${r.legacyName})` : ""} -> video titled "${r.videoTitle}"`);
  }

  console.log("");
  console.log(`Written to ${OUTPUT_PATH} (${auditRows.length} rows).`);
}

main().catch((e) => {
  console.error("[video-audit] failed:", e);
  process.exit(1);
});
