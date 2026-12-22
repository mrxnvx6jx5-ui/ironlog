/**
 * Exercise overhaul Step 5 Option B (docs/exercise-overhaul.md): the video
 * audit (docs/video-audit.csv) found 34 of the 74 active exercises with a
 * video have one that looks wrong — see the audit script's own history for
 * why (mostly pre-dates the overhaul; a handful of generic videos were
 * reused across many originally-distinct exercises). Rather than ship that,
 * the video UI is hidden app-wide until a verified replacement pipeline
 * exists (Step 5's "Option A", not done). Nothing is dropped: videoUrl
 * stays on LibraryExercise, untouched.
 *
 * A plain exported constant, not a per-user/per-session toggle — this is a
 * single on/off switch for the whole app. Override via env only if you
 * need to flip it without a redeploy; omit the env var and it's off.
 */
export const FEATURE_VIDEOS_ENABLED = process.env.NEXT_PUBLIC_FEATURE_VIDEOS === "true";
