# Everkinetic trace quality review

Step 3 Part B item 4 (docs/exercise-overhaul.md). `scripts/trace-everkinetic.ts --all`
traced 264 Everkinetic exercises (525 frames) into `public/exercise-art/everkinetic-*/`.

## The honest result

The automated fill-ratio check (`BLOB_FILL_RATIO` in the script) flagged
**zero** frames as suspect on the full run. That number is wrong — I reviewed
contact sheets of all 264 exercises myself (not just the 5-sample demo) and
found a real, non-trivial failure rate the heuristic doesn't catch: roughly
**a fifth to a quarter of exercises have at least one frame that traces as an
unrecognizable blob**, not a human figure. Confirmed at full 512×512
resolution, not a thumbnail-scale illusion (I checked — see the script's own
history in its header comment for how that concern got raised and ruled
out for the specific cases checked).

**Why fill-ratio didn't catch it**: the failure mode isn't "everything merged
into one dense mass" (which it does detect — see the `--sample 5` write-up).
It's a *topologically wrong* shape that's still got plenty of negative
space — distorted, but not dense — so the simple pixel-count heuristic sees
a normal-looking ratio and waves it through.

## Where it clusters

Not a clean "lying exercises are bad" rule — some reclined poses (flutter
kicks, several lying bicep curl variants) trace fine. The actual pattern:
**incline/reclined bench positions and tight close-up single-joint shots**
(neck isometrics, hack squat machine, kneeling triceps extensions) pack a lot
of linework into a small area, and even the reduced dilation radius (3px,
tuned down from 6px after it blobbed two neck exercises in the 5-sample
check) merges it.

## Confirmed bad (non-exhaustive — flagged from a full visual pass, not
individually re-verified at full resolution except where noted)

`air-bike` (verified), `dumbbell-incline-bench-press` (verified),
`flat-bench-leg-raises` (verified), `hyperextensions` (verified),
`ab-rollout-on-knees-with-barbell`, `cross-body-crunch`,
`incline-bench-press-with-dumbbells`, `incline-cable-flys`,
`incline-dumbbell-flys`, `incline-shoulder-press`, `incline-triceps-extension*`
(several variants), `kneeling-triceps-extension*` (several variants),
`lying-high-bench-biceps-curl`, `lying-incline-curl*`, `lying-leg-curl-machine`,
`lying-squat`, `machine-bench-press`, `hack-squat-machine`,
`one-arm-bench-press`, `one-arm-biceps-concentration*`,
`one-armed-biased-pullover`, `rocking-standing-calf-raise`,
`seated-overhead-triceps*`, `static-neck-flexion-extension` (already known
from the 5-sample review), `thigh-abductor`, `tricep-dips-using-body-weight`,
`underhand-pull-down*`.

Ball-based exercises (`biceps-curl-on-stability-ball`, `exercise-ball-pull-in`,
`crunches-with-legs-on-stability-ball`, `medicine-ball-biceps-curl*`) trace as
round blob shapes too — but that may be partly honest: a body draped over a
round ball is a rounder silhouette than most poses. Worth a human look before
assuming these are trace failures rather than accurate (if unflattering)
renders.

## What this means for Step 4

**Don't auto-map any exercise to an Everkinetic slug without a quality gate.**
The fill-ratio check alone is not sufficient. Options, not decided here:
- hand-curate a blocklist from a full visual pass (slower, most reliable)
- re-run the bad subset with a per-image-tuned dilation radius (no single
  radius works for both "gappy full-body outline" and "dense closeup" —
  confirmed in the 5-sample review)
- treat Everkinetic as last-resort only, and accept "no animation" (already
  the documented behaviour for an unmapped exercise) for any exercise whose
  only candidate traces badly

## Contact sheets

Rendered during this review, not committed (large, one-off): `/tmp/contact-sheet-0.png`
through `/tmp/contact-sheet-3.png` (all 264 exercises, 2 frames each,
labelled). Regenerate with the inline script in this review's originating
session, or render any single exercise directly — every traced file is a
normal SVG at `public/exercise-art/everkinetic-<slug>/frame-N.svg`.
