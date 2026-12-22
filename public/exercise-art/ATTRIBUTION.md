# Attribution

Exercise overhaul Step 3 (docs/exercise-overhaul.md, see the "Animation
source" section and `docs/animation-sources.md` for the exact commits).

## Workout Guide

302 of this folder's exercises (3 frames each, one per numbered subfolder
below this directory, e.g. `squat/frame-1.svg`) are from **Workout Guide**
by [Bryl Lim](https://bryllim.com) —
[github.com/bryllim/workout-guide](https://github.com/bryllim/workout-guide),
commit `aac5992` (see `docs/animation-sources.md`).

Licensed **CC BY-SA 4.0**. Changes made here: the hardcoded `fill="#fff"` on
each frame's single `<path>` was replaced with `fill="currentColor"` so the
figure can be recoloured from CSS (`scripts/import-workout-guide-art.ts`) —
no other change to the artwork.

Workout Guide's own `ATTRIBUTION.md` additionally notes that 76 of its
first-pose frames are themselves direct rasterized adaptations of
**Everkinetic** artwork (below) — one more reason Everkinetic is credited
here even where only Workout Guide's files are used.

## Everkinetic

Exercises not covered by Workout Guide fall back to **Everkinetic**, created
by Greg Priday —
[github.com/everkinetic/data](https://github.com/everkinetic/data)
(project site: everkinetic.com), commit `446bb9a` (see
`docs/animation-sources.md`).

Licensed **CC BY-SA 4.0**. Everkinetic's source art is a two-tone
black-outline-on-white illustration, not a solid silhouette — stylistically
different from Workout Guide. Fallback frames in this folder were converted
to a solid single-colour silhouette (rasterize, crop to a shared box, trace
to one path with potrace — `scripts/trace-everkinetic.ts`) so they read
consistently with Workout Guide's figures rather than looking like a
different illustration style sitting next to them.

## Licence

Both sources are CC BY-SA 4.0 — see `LICENSE` in this folder for the full
text. Any adaptation (including the recolouring and tracing done here) must
be shared under the same licence and must retain this attribution.
