/**
 * Exercise overhaul Step 3 Part B item 4 (docs/exercise-overhaul.md): copies
 * every Workout Guide exercise's 3 SVG frames from the cloned source
 * (data/animation-sources/workout-guide, gitignored — see
 * docs/animation-sources.md for the exact commit) into public/exercise-art/,
 * one folder per slug, keeping the original slug name so every file traces
 * back to its source.
 *
 * The only change made to the art itself: `fill="#fff"` -> `fill="currentColor"`
 * on the single <path> in each frame (Part A confirmed every one of the 906
 * frames is exactly one <path>, that exact fill, nothing else to strip).
 * `currentColor` lets ExerciseAnimation.tsx recolour the figure with a plain
 * CSS `color` on the wrapping element — no hardcoded hex anywhere, and no
 * per-frame DOM rewriting needed at render time.
 *
 * Re-run anytime to re-sync after a source update; it's a straight copy, not
 * additive — each slug folder is fully rewritten from the source, not merged.
 *
 * Usage:
 *   npx tsx scripts/import-workout-guide-art.ts
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SOURCE_DIR = "data/animation-sources/workout-guide/packages/workout-guide/assets";
const DEST_DIR = "public/exercise-art";

function stripFill(svg: string): string {
  const replaced = svg.replace('fill="#fff"', 'fill="currentColor"');
  if (replaced === svg) throw new Error(`expected fill="#fff" not found — source art may have changed`);
  return replaced;
}

function main() {
  const slugs = readdirSync(SOURCE_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  mkdirSync(DEST_DIR, { recursive: true });

  let frameCount = 0;
  for (const slug of slugs) {
    const destSlugDir = join(DEST_DIR, slug);
    rmSync(destSlugDir, { recursive: true, force: true });
    mkdirSync(destSlugDir, { recursive: true });

    for (const frame of ["frame-1", "frame-2", "frame-3"]) {
      const svg = readFileSync(join(SOURCE_DIR, slug, `${frame}.svg`), "utf8");
      writeFileSync(join(destSlugDir, `${frame}.svg`), stripFill(svg));
      frameCount++;
    }
  }

  console.log(`Copied ${slugs.length} exercises (${frameCount} frames) from Workout Guide into ${DEST_DIR}/.`);
}

main();
