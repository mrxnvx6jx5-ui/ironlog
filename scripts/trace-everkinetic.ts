/**
 * Exercise overhaul Step 3 Part B item 4 (docs/exercise-overhaul.md):
 * converts an Everkinetic pose (a black-outline-on-white sketch — see Part
 * A's report, it is NOT a single fillable path or even a solid shape) into
 * a solid single-colour silhouette, so Everkinetic fallbacks read
 * consistently with Workout Guide's figures rather than as a different
 * illustration style sitting next to them.
 *
 * Why this needs more than "rasterize + potrace": potrace traces whichever
 * pixels are dark into filled shapes. Feeding it the raw sketch would trace
 * the thin outline STROKES themselves (a vectorized sketch, still just
 * lines) — not the body silhouette the lines enclose. So before tracing,
 * this:
 *   1. rasterizes the source SVG (sharp, onto an explicit white background)
 *   2. thresholds to a 1-bit ink/background mask
 *   3. flood-fills from every edge pixel, marking everything reachable as
 *      "outside" — anything NOT reached (the original ink, plus any
 *      background pocket fully enclosed by it, e.g. the gap between an arm
 *      and the torso) becomes "inside": the actual body silhouette
 *   4. crops to the inside region's bounding box (plus a margin) and
 *      resizes onto a fixed 512x512 canvas — Workout Guide's own frame
 *      size, "a shared box" so fallback figures aren't a different scale
 *   5. potrace traces the resulting solid black/white mask into one path
 *
 * Output matches Workout Guide's frame shape — one <path>, fill="currentColor",
 * 512x512 viewBox — so ExerciseAnimation.tsx doesn't need to know which
 * source backed a given frame.
 *
 * Usage:
 *   npx tsx scripts/trace-everkinetic.ts --sample 5   # demo a handful, print where they land — review before the full run
 *   npx tsx scripts/trace-everkinetic.ts <name>        # trace one exercise (by its Everkinetic `name` slug) into public/exercise-art/
 *   npx tsx scripts/trace-everkinetic.ts --all          # trace every Everkinetic exercise not already in public/exercise-art/ (Workout Guide coverage)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import potrace from "potrace";

const SOURCE_SVG_DIR = "data/animation-sources/everkinetic-data/dist/svg";
const EXERCISES_JSON = "data/animation-sources/everkinetic-data/exercises.json";
const DEST_DIR = "public/exercise-art";
const CANVAS = 512;
const RASTER_SCALE = 4; // render well above target res so potrace has clean edges to work with
const INK_THRESHOLD = 200; // 0-255 luminance; below this counts as "ink"
const DILATE_RADIUS = 3; // px, at RASTER_SCALE — bridges small gaps in the hand-drawn outline before flood-filling
const CROP_MARGIN = 0.08; // fraction of the cropped silhouette's own size, added on each side

type EverkineticExercise = { name: string; id_num: string };

function loadExercises(): EverkineticExercise[] {
  return JSON.parse(readFileSync(EXERCISES_JSON, "utf8"));
}

/** Rasterizes one Everkinetic SVG onto an explicit white background — the
 *  source's own background rect is already white, but flattening removes
 *  any ambiguity from alpha. */
async function rasterize(svgPath: string): Promise<{ data: Buffer; width: number; height: number }> {
  const svg = readFileSync(svgPath);
  const meta = await sharp(svg).metadata();
  const width = Math.round((meta.width ?? CANVAS) * RASTER_SCALE);
  const height = Math.round((meta.height ?? CANVAS) * RASTER_SCALE);
  const { data, info } = await sharp(svg)
    .resize(width, height)
    .flatten({ background: "#ffffff" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Binary dilation (two 1-D passes — O(w*h*radius), not O(w*h*radius^2)):
 *  a pixel becomes ink if any ink pixel sits within `radius` on either axis.
 *  Bridges the small gaps a hand-drawn outline leaves where two strokes
 *  almost but don't quite meet — without this, the flood-fill below leaks
 *  straight through that gap and "outside" swallows the whole figure (seen
 *  on the first --sample run: tate-press traced as a bare diagonal line). */
function dilate(isInk: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const horizontal = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let hit = 0;
      for (let dx = -radius; dx <= radius && !hit; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < width && isInk[row + nx]) hit = 1;
      }
      horizontal[row + x] = hit;
    }
  }
  const dilated = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let hit = 0;
      for (let dy = -radius; dy <= radius && !hit; dy++) {
        const ny = y + dy;
        if (ny >= 0 && ny < height && horizontal[ny * width + x]) hit = 1;
      }
      dilated[y * width + x] = hit;
    }
  }
  return dilated;
}

/** Flood-fills from every border pixel over background-coloured pixels,
 *  marking them reached. Anything left unreached — the ink itself, and any
 *  background fully enclosed by it — is the silhouette. 4-connected BFS over
 *  a typed array is plenty fast at these resolutions (a few thousand px). */
function floodFillOutside(pixels: Buffer, width: number, height: number): Uint8Array {
  const rawInk = new Uint8Array(width * height);
  for (let i = 0; i < rawInk.length; i++) rawInk[i] = pixels[i] < INK_THRESHOLD ? 1 : 0;
  const dilatedInk = dilate(rawInk, width, height, DILATE_RADIUS);
  const isInk = (i: number) => dilatedInk[i] === 1;
  const outside = new Uint8Array(width * height); // 1 = reached from the border
  const stack: number[] = [];

  for (let x = 0; x < width; x++) {
    for (const y of [0, height - 1]) {
      const i = y * width + x;
      if (!isInk(i) && !outside[i]) { outside[i] = 1; stack.push(i); }
    }
  }
  for (let y = 0; y < height; y++) {
    for (const x of [0, width - 1]) {
      const i = y * width + x;
      if (!isInk(i) && !outside[i]) { outside[i] = 1; stack.push(i); }
    }
  }

  while (stack.length > 0) {
    const i = stack.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    const neighbours = [
      x > 0 ? i - 1 : -1,
      x < width - 1 ? i + 1 : -1,
      y > 0 ? i - width : -1,
      y < height - 1 ? i + width : -1,
    ];
    for (const n of neighbours) {
      if (n >= 0 && !isInk(n) && !outside[n]) { outside[n] = 1; stack.push(n); }
    }
  }

  return outside;
}

/** Bounding box of every pixel NOT reached by floodFillOutside — the
 *  silhouette's own extent, for the "crop to a shared box" step. */
function boundingBox(outside: Uint8Array, width: number, height: number) {
  let minX = width, minY = height, maxX = 0, maxY = 0;
  let found = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (outside[y * width + x]) continue;
      found = true;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!found) throw new Error("no silhouette pixels found — check INK_THRESHOLD");
  return { minX, minY, maxX, maxY };
}

/** A real human-figure silhouette has a lot of negative space — the gaps
 *  between arms, legs and torso. A dense close-up pose can dilate-merge
 *  those gaps shut (seen on static-neck-flexion-extension at the --sample 5
 *  review — see the script's own history) and come out as a near-solid
 *  blob instead. Fraction of the cropped bounding box that's actually
 *  silhouette is a cheap, reliable tell: a normal figure lands well under
 *  this; a merged blob is close to 1. */
const BLOB_FILL_RATIO = 0.82;

/** The full pipeline for one Everkinetic SVG: rasterize -> flood-fill ->
 *  crop to the shared 512x512 box -> potrace -> one <path>. Returns the SVG
 *  plus whether it's likely a merged blob, for the caller to flag rather
 *  than silently ship. */
async function traceToSilhouette(svgPath: string): Promise<{ svg: string; suspect: boolean; fillRatio: number }> {
  const { data, width, height } = await rasterize(svgPath);
  const outside = floodFillOutside(data, width, height);
  const box = boundingBox(outside, width, height);

  const boxArea = (box.maxX - box.minX + 1) * (box.maxY - box.minY + 1);
  let insideCount = 0;
  for (let y = box.minY; y <= box.maxY; y++) {
    for (let x = box.minX; x <= box.maxX; x++) {
      if (!outside[y * width + x]) insideCount++;
    }
  }
  const fillRatio = insideCount / boxArea;

  // Solid mask: silhouette = black, everything else = white — this is what
  // potrace actually traces, not the original sketch.
  const mask = Buffer.alloc(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = outside[i] ? 255 : 0;

  const boxW = box.maxX - box.minX;
  const boxH = box.maxY - box.minY;
  const marginX = Math.round(boxW * CROP_MARGIN);
  const marginY = Math.round(boxH * CROP_MARGIN);
  const cropX = Math.max(0, box.minX - marginX);
  const cropY = Math.max(0, box.minY - marginY);
  const cropW = Math.min(width - cropX, boxW + marginX * 2);
  const cropH = Math.min(height - cropY, boxH + marginY * 2);

  const canvasBuffer = await sharp(mask, { raw: { width, height, channels: 1 } })
    .extract({ left: cropX, top: cropY, width: cropW, height: cropH })
    .resize(CANVAS, CANVAS, { fit: "contain", background: "#fff" })
    .png()
    .toBuffer();

  const pathTag = await new Promise<string>((resolve, reject) => {
    potrace.trace(canvasBuffer, { threshold: 128, color: "currentColor", background: "transparent" }, (err: Error | null, svg: string) => {
      if (err) return reject(err);
      resolve(svg);
    });
  });

  // potrace.trace() returns a full <svg>...<path .../></svg> document at the
  // traced bitmap's own pixel size — re-wrap at the canvas size so every
  // traced frame shares Workout Guide's exact viewBox convention.
  const pathMatch = pathTag.match(/<path[^>]*\/>/);
  if (!pathMatch) throw new Error("potrace produced no <path>");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">${pathMatch[0]}</svg>`;
  return { svg, suspect: fillRatio > BLOB_FILL_RATIO, fillRatio };
}

type FrameResult = { frame: string; suspect: boolean; fillRatio: number };

async function traceExercise(name: string, idNum: string): Promise<FrameResult[]> {
  const destDir = join(DEST_DIR, `everkinetic-${name}`);
  mkdirSync(destDir, { recursive: true });

  const results: FrameResult[] = [];
  const relaxationPath = join(SOURCE_SVG_DIR, `${idNum}-relaxation.svg`);
  const tensionPath = join(SOURCE_SVG_DIR, `${idNum}-tension.svg`);

  if (existsSync(relaxationPath)) {
    const { svg, suspect, fillRatio } = await traceToSilhouette(relaxationPath);
    writeFileSync(join(destDir, "frame-1.svg"), svg);
    results.push({ frame: "frame-1 (relaxation)", suspect, fillRatio });
  }
  if (existsSync(tensionPath)) {
    const { svg, suspect, fillRatio } = await traceToSilhouette(tensionPath);
    writeFileSync(join(destDir, "frame-2.svg"), svg);
    results.push({ frame: "frame-2 (tension)", suspect, fillRatio });
  }
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const sampleIdx = args.indexOf("--sample");
  const all = args.includes("--all");
  const exercises = loadExercises();

  let targets: EverkineticExercise[];
  if (sampleIdx !== -1) {
    const n = Number(args[sampleIdx + 1]);
    const withArt = exercises.filter((e) => existsSync(join(SOURCE_SVG_DIR, `${e.id_num}-tension.svg`)) || existsSync(join(SOURCE_SVG_DIR, `${e.id_num}-relaxation.svg`)));
    targets = withArt.slice(0, n);
  } else if (all) {
    const workoutGuideSlugs = new Set(readdirSync("data/animation-sources/workout-guide/packages/workout-guide/assets"));
    targets = exercises.filter(
      (e) =>
        !workoutGuideSlugs.has(e.name) &&
        (existsSync(join(SOURCE_SVG_DIR, `${e.id_num}-tension.svg`)) || existsSync(join(SOURCE_SVG_DIR, `${e.id_num}-relaxation.svg`))),
    );
  } else {
    const name = args[0];
    if (!name) {
      console.error("Usage: npx tsx scripts/trace-everkinetic.ts <name> | --sample <n> | --all");
      process.exit(1);
    }
    const match = exercises.find((e) => e.name === name);
    if (!match) throw new Error(`no Everkinetic exercise named "${name}"`);
    targets = [match];
  }

  console.log(`Tracing ${targets.length} exercise(s)...`);
  const suspects: string[] = [];
  for (const ex of targets) {
    const frames = await traceExercise(ex.name, ex.id_num);
    const summary = frames.map((f) => `${f.frame}${f.suspect ? " ⚠ SUSPECT" : ""} (fill ${f.fillRatio.toFixed(2)})`).join(", ");
    console.log(`  ${ex.name} (${ex.id_num}): ${summary} -> public/exercise-art/everkinetic-${ex.name}/`);
    for (const f of frames) if (f.suspect) suspects.push(`${ex.name} ${f.frame}`);
  }

  console.log("");
  if (suspects.length > 0) {
    console.log(`${suspects.length} frame(s) look like a merged blob (fill ratio over ${BLOB_FILL_RATIO}) — worth a manual look before relying on them:`);
    for (const s of suspects) console.log(`  ${s}`);
  } else {
    console.log("No suspect frames (fill ratio stayed under the blob threshold for all of them).");
  }
}

main().catch((e) => {
  console.error("[trace-everkinetic] failed:", e);
  process.exit(1);
});
