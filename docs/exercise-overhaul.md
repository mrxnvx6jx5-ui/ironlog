# IronLog exercise overhaul: prompt sequence

Save this file in the repo as `docs/exercise-overhaul.md`. Every prompt below points Claude Code back to it, so you don't have to paste the ground rules each time.

Run each step in a fresh Claude Code session (`/clear` first). Each step ends at a stop point. Don't start the next step until you've checked the current one.

---

## The approach

- **free-exercise-db (github.com/yuhonas/free-exercise-db) is the source of truth** for the exercise library.
- **Only exercises with history get matched.** "History" means the exercise is referenced by any other table: workout logs, sets, PRs, templates, programs, favourites, anything.
- **Matched exercises are updated in place.** The existing row keeps its `id` and takes on the GitHub exercise's name, details and `source_id`. Because the `id` doesn't change, every history row stays attached with no repointing.
- **Two history exercises that match the same GitHub exercise are merged.** One row becomes the GitHub exercise; the other's history rows are repointed to it through an audit table so the change can be reversed.
- **History exercises with no GitHub match are kept as legacy.** They are hidden from the library but still show in history. They are never deleted, because deleting them would delete or orphan the history.
- **Exercises with no history and no match are archived**, not deleted. The library shows only GitHub exercises. Hard deletion is a separate cleanup step, later, if you still want it.
- **The rest of the GitHub dataset is imported as new rows.**

End state: the library browse shows GitHub exercises only. Every history row still exists and points at an exercise.

**Exception (2026-12-30, docs/program-creation.md Step 1):** free-exercise-db has nothing tagged yoga or Pilates, and adding those as exercise types without exercises to back them would let the AI label stretches as yoga. 46 custom bodyweight exercises (22 yoga, 24 Pilates mat work) were added with `source = 'custom'`, plus `disciplines` tags on 4 existing GitHub-sourced exercises that already fit (Child's Pose, Cat Stretch, Seated Spinal Twist, Plank) rather than duplicating them. The library's full name-space (active, inactive and archived) was checked first for every proposed exercise. This is the only deliberate exception to "GitHub is the source of truth" — any future addition should go through free-exercise-db, not repeat this.

---

## Ground rules (apply to every step)

1. **No history row is ever deleted.** The total row count of every table that references exercises must be identical before and after every step.
2. **Exercise IDs that have history are kept.** They are updated in place, never deleted or recreated.
3. **No exercise is hard-deleted in this project.** Removing from the library means setting `is_archived = true`.
4. **History rows are only repointed in an approved merge**, and every repoint is recorded in `exercise_merge_audit` (table_name, row_id, old_exercise_id, new_exercise_id, merged_at) so it can be reversed.
5. **Old values are preserved.** Before an exercise row is updated in place, its old name, description and video ID are copied to `legacy_*` columns.
6. **Every schema change is a migration file** that is reversible (includes a rollback) and is shown to me before it runs.
7. **Run `verify-history` before and after any database change** and compare against `docs/history-snapshot.csv`. Any unexpected difference means stop, roll back, and tell me.
8. **Work on a branch**, not main. Commit at the end of each step.
9. **Dry run first.** Any script that writes to the database supports `--dry-run` and is run that way first, with output shown to me.
10. **Stop at the stop point.** Don't continue into the next step.

---

## Step 0: Safety baseline

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 0: Safety baseline. Make no changes to existing data or schema.

1. Create a branch called exercise-overhaul.
2. Find every table and column that references exercises: foreign keys, plus any column that stores an exercise ID or exercise NAME without a formal FK (e.g. JSON in templates, text names in logs). List them for me and flag every name-based reference separately, because renaming an exercise would break those.
3. Check whether users can create their own custom exercises. If so, tell me how custom exercises are distinguished from the built-in library. Custom exercises are out of scope for matching and must not be archived.
4. Tell me exactly how to take a full database backup for this project (Supabase dashboard backup and/or pg_dump command). Don't run anything destructive.
5. Write scripts/verify-history (SQL or TS, whichever suits the project) that outputs:
   - total row count of every referencing table
   - for each exercise_id: count of rows in each referencing table
   - orphan check: any row referencing an exercise_id that doesn't exist, or a name that doesn't match any exercise
   - archived check: list any history rows pointing at an exercise where is_archived = true and the exercise is not marked legacy (once those columns exist; skip if not)
   - a single checksum of the totals so before/after can be compared at a glance
   It must also accept an optional --merge-map file (old_exercise_id -> new_exercise_id) and, when given, verify that per-exercise counts after a merge equal the sum of the merged exercises' counts before.
6. Run it and save the output to docs/baseline-history.txt.
7. Save a full snapshot of every history row to docs/history-snapshot.csv: table_name, row_id, exercise_id (and exercise name for name-based references). Keep it out of git if it contains personal data; tell me where it is.
8. Export the current exercises table to docs/exercises-before.csv with an extra column history_count (total references across all tables).
9. Report: total exercises, how many have history, how many have none, how many are custom.

Stop point: show me the referencing tables, the name-based references, the backup instructions and the counts from step 9. Wait for me to confirm the backup is done.
```

---

## Step 1: Library migration to GitHub source of truth

```
Read docs/exercise-overhaul.md and follow its ground rules, especially The approach section. This is Step 1: Library migration.

Part A: matching (no database writes)
1. Download free-exercise-db (github.com/yuhonas/free-exercise-db, dist/exercises.json) into data/free-exercise-db/. Add to .gitignore if large and note the source and commit hash.
2. Report the dataset's category counts (strength, stretching, plyometrics, strongman, powerlifting, cardio, olympic weightlifting, etc.). I'll tell you which categories to import into the library. Matching uses the full dataset regardless.
3. Write scripts/match-exercises that matches ONLY our exercises with history_count > 0 (excluding custom exercises) to the dataset:
   - exact match on normalised name (lowercase, strip punctuation, singular/plural, "db"/"dumbbell", "bb"/"barbell", "ez"/"ez-bar" etc.)
   - then fuzzy match with a score, also comparing equipment
   - for anything below the fuzzy threshold, list the top 3 candidates
   - no LLM for matching; deterministic script only
4. Output docs/exercise-matches.csv with: our_id, our_name, history_count, github_id, github_name, score, status (exact / fuzzy / none), proposed_action.
   proposed_action is one of:
   - become:<github_id>  (update this row in place to be the GitHub exercise)
   - merge_into:<our_id>  (another of our history exercises matched the same github_id; pick the one with the most history as the survivor)
   - keep_legacy  (no acceptable match)
5. Flag every github_id that more than one of our exercises matched.

Stop point A: show me counts by status and proposed_action, all fuzzy rows, all keep_legacy rows with their top 3 candidates, and all merges. I'll correct the CSV by hand. Don't continue until I say the CSV is final.

Part B: schema (after I approve the CSV)
6. Migration adding to exercises: source ('github' | 'legacy' | 'custom'), source_id (unique, nullable), is_archived (default false), legacy_name, legacy_description, legacy_video_id, plus columns for the GitHub fields we don't already have (force, level, mechanic, equipment, primary_muscles, secondary_muscles, instructions, category, images). Create exercise_merge_audit. Show me the migration, then run it.
7. Run verify-history. Must match baseline exactly.

Part C: apply (each sub-step: dry run, show me, wait for OK, run, verify-history)
8. In-place updates: for each become: row, copy old name/description/video_id into legacy_* columns, then set name and GitHub fields, source = 'github', source_id = github_id. Do not change id. For any name-based references found in Step 0, update the stored name in the same transaction and log each change.
9. Merges: for each merge_into: row, repoint its history rows to the survivor, writing every change to exercise_merge_audit, then set is_archived = true on the merged row. One transaction per merge. Run verify-history with --merge-map and show me the result.
10. Legacy: set source = 'legacy', is_archived = true for keep_legacy rows. History views must still display these by name.
11. Archive: set is_archived = true for built-in exercises with no history and no match.
12. Import: insert the remaining GitHub exercises (approved categories only) that aren't already a source_id, as new rows with source = 'github'.
13. Final verify-history against baseline and snapshot: every history row present, every history row's exercise_id either unchanged or changed exactly as recorded in exercise_merge_audit, no orphans.

Part D: app changes
14. Library browse, search and exercise pickers show only is_archived = false. History, PRs and past workouts show any exercise regardless of is_archived.
15. Write a rollback script that reverses Part C using the legacy_* columns and exercise_merge_audit. Test it on a local or branch database only, not production, and tell me the result.

Stop point: final verify-history comparison, counts (became github / merged / legacy / archived / imported), rollback test result, commit.
```

---

## Step 2: Descriptions

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 2: Descriptions. Only the new exercise_content table is written in this step.

1. Migration for exercise_content: exercise_id FK, cues (jsonb array), common_mistake text, model, generated_at. Do not touch the exercises table.
2. Write scripts/rewrite-descriptions that, for each exercise where source = 'github' and is_archived = false, rewrites the GitHub instructions into:
   - 3 to 5 short cues, plain Australian English, second person, no fluff
   - 1 common mistake
   Use the Anthropic API with claude-haiku (key from env, never committed), batches of 20, JSON output validated against a schema, retry on invalid JSON. Cache to data/rewrites.json so re-runs don't re-spend tokens.
   If no API key is set, stop and tell me instead of doing it in-session.
3. Run with --dry-run on 10 random exercises and show me the output. Wait for approval.
4. Run for all, insert into exercise_content, verify-history before and after.
5. UI: show exercise_content cues, falling back to the GitHub instructions when no row exists.

Stop point: count written, any failures, commit.
```

---

## Animation source (Steps 3 and 4)

We're using existing open-licensed art rather than building our own rig:

| Source | What it is | Licence |
|---|---|---|
| **Workout Guide** (github.com/bryllim/workout-guide) | 302 exercises, 3 frames each, transparent 512 x 512 SVGs, identified by slug (e.g. `push-up`) | Art: CC BY-SA 4.0. Code: MIT |
| **Everkinetic** (github.com/everkinetic/data) | The original pose drawings Workout Guide is built on. Two poses per exercise (relaxed and tensed). Fallback for exercises Workout Guide doesn't cover | CC BY-SA 4.0 |

Each Workout Guide frame is a single SVG path, so it can be filled with any colour from our palette. That gives the silhouette look without editing the artwork. The GymMane app (github.com/InlitX/GymMane) already does exactly this and is a useful reference: see its CREDITS.md.

Known limits, to confirm in Step 3:
- It's frame-based (2 or 3 poses), not smooth motion. Stepping between frames with a short crossfade reads as an animation.
- It probably has one body type, not male and female versions. If so, there is no male/female toggle.
- Coverage is roughly 300 to 390 movements against a larger library. Several of our exercises can share one illustration (same movement, different equipment). Exercises with no match show no animation.

Licence obligations (CC BY-SA 4.0):
- Credit Workout Guide (Bryl Lim) and Everkinetic in the app, with a link to the licence.
- Our recoloured or traced copies of the art stay under CC BY-SA 4.0. Keep them in their own folder with the licence file. The rest of the app's code is not affected.

Rejected sources:
- **Gym Visual GIFs** (used by ExerciseDB and hasaneyldrm/exercises-dataset): copyrighted, redistributed with permission at 180 x 180 only, with mandatory credit, and fixed colours.
- **WorkoutLabs**: commercial licence, paid.
- **free-exercise-db photos**: the licence on the images themselves is unclear, and they're photos, not silhouettes.
- **gengyueworks/gym-exercise-guide**: no licence stated, so it can't be used.

---

## Step 3: Import animation art and build the player

```
Read docs/exercise-overhaul.md and follow its ground rules, including the Animation source section. This is Step 3: Animation art and player. No database changes in this step.

Part A: import and inspect
1. Clone github.com/bryllim/workout-guide and github.com/everkinetic/data into data/animation-sources/ (gitignored). Record the commit hash of each in docs/animation-sources.md.
2. Report back:
   - number of Workout Guide exercises and frames per exercise, and what each frame shows (start / mid / end)
   - whether each frame really is a single <path> that can be filled with one colour
   - whether there is more than one body type (male/female). Don't assume; check the files.
   - number of Everkinetic exercises not covered by Workout Guide, and their file format in dist/svg
   - LICENSE text for each repo and the exact attribution each asks for
3. Find the app's colour tokens (CSS variables, Tailwind config or theme file). List what you'll use for figure fill and background.

Stop point A: show me the report. Wait for me before Part B.

Part B: build the player
4. Copy the art into the app as static assets under public/exercise-art/ (or src/assets/exercise-art/), one folder per slug, keeping the original slug names so every file traces back to its source. Put the CC BY-SA 4.0 licence and an ATTRIBUTION.md in that folder.
   - Workout Guide frames: keep the path data unchanged; strip the hardcoded fill so colour comes from CSS.
   - Everkinetic fallback: only if Part A shows it isn't already a single fillable path, write scripts/trace-everkinetic that rasterises, crops to a shared box and traces each pose into one path (potrace). Show me 5 results before converting the rest.
5. Build an ExerciseAnimation React component:
   - props: slug, size
   - renders the frames inline as SVG, fill from CSS variables only, no hardcoded hex
   - loops through the frames with a short crossfade (around 0.8 to 1.2 s per frame, configurable)
   - respects prefers-reduced-motion: shows the frames side by side as a static sequence instead of looping
   - lazy-loads art so the exercise list doesn't pull in every SVG
   - no new animation library unless you justify it
   - optional experiment, behind a flag: morph between frames with a path interpolation library (e.g. flubber). Show me both versions on 3 exercises; we keep the crossfade unless the morph clearly looks better.
6. Add a credits section to the app's about/settings screen crediting Workout Guide by Bryl Lim and Everkinetic, both under CC BY-SA 4.0, with links.
7. Add a dev-only preview page showing 12 exercises across different movements (squat, deadlift, bench press, overhead press, row, pull-up, lunge, curl, push-up, plank, lateral raise, hip thrust), in light and dark theme.

Stop point B: give me the preview URL. I'll review the look before mapping.
```

---

## Step 4: Map exercises to animation art

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 4: Animation mapping. Additive changes only.

Part A: mapping (no database writes)
1. Write scripts/map-animations that, for every exercise where is_archived = false, proposes an art slug:
   - first: Workout Guide, by normalised name, then fuzzy name plus equipment
   - then: Everkinetic fallback the same way
   - many-to-one is fine: equipment variants of the same movement can share one illustration (e.g. barbell and dumbbell bench press). Mark these as shared.
   - deterministic script first; only send the ambiguous remainder to claude-haiku in one batch, cached, asking it to pick from a supplied candidate list (never to invent a slug)
2. Every proposed slug must exist on disk. Fail the script if any doesn't.
3. Output docs/animation-map.csv: exercise_id, name, equipment, art_source (workout-guide / everkinetic / none), art_slug, shared (y/n), method (exact / fuzzy / llm), score.
4. Report coverage: count and % of active exercises with art, and the unmapped list sorted by how often each exercise appears in history (most-used first).

Stop point A: show me coverage, all fuzzy and llm rows, and the top 30 unmapped. I'll edit the CSV.

Part B: write the mapping (after I approve)
5. Migration: new table exercise_animation (exercise_id FK unique, art_source, art_slug, frame_count, mapped_at). Don't add columns to exercises. Show me, then run.
6. verify-history, apply with --dry-run, show the diff, apply, verify-history. Must match.

Part C: wire it in
7. Exercise detail screen shows ExerciseAnimation when a mapping exists. No mapping shows nothing, not a broken placeholder or empty box.
8. Archived and legacy exercises in history views: show the animation if one is mapped, otherwise nothing.
9. Check bundle size before and after; art must load per exercise, not in the main bundle.

Stop point C: final verify-history, coverage numbers, bundle size before/after, commit.
```

For unmapped exercises you use often, the options are: accept no animation, find a close-enough shared illustration, or later build a small custom set for just those. Don't decide until you've seen the coverage report.

---

## Step 5: Videos

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 5: Videos.

1. Audit every existing video reference on active exercises (is_archived = false). Note that exercises updated in place in Step 1 still carry their old video ID, which may not match the new GitHub name. Check each with the YouTube oEmbed endpoint (no key needed). Output docs/video-audit.csv: exercise_id, name, legacy_name, video_id, status (ok / unavailable), video_title.
2. Flag likely mismatches: video title doesn't contain the exercise name or a close variant.

Stop point A: counts and flagged list. I'll choose Option A or B.

Option A: keep videos
3. Write scripts/find-videos using the YouTube Data API (key from env) that searches "<exercise name> form" restricted to this channel whitelist: [I'll supply]. Max 1 search per exercise, only for exercises with no video, unavailable, or flagged. Cache results.
4. Output docs/video-candidates.csv with top 3 candidates per exercise for me to pick by hand.
5. Add a new column video_id_verified (don't overwrite the old one). Dry run, then apply, verify-history before and after.
6. UI uses video_id_verified only. Unverified exercises show no video.

Option B: drop videos
3. Hide the video UI behind a feature flag set to off. Don't drop the column or delete data.

Stop point: commit, summary per active exercise (animation / video / both / neither).
```

---

## Later: cleanup (not now)

Only after a few weeks of the new library working, with a fresh backup and a clean verify-history run:
- drop legacy_* columns and old description/video columns
- optionally hard-delete archived exercises with zero history (never ones with history, never legacy)
- keep exercise_merge_audit permanently; it's small and it's your only record of merges

Ask for this explicitly as its own task.

---

## Keeping token use down

- Fresh session per step (`/clear`). Long sessions re-read the whole history every turn.
- Point at this file; don't paste rules into the chat.
- Matching is a deterministic script. Bulk content work goes through scripts calling Haiku with caching, not through the conversation.
- Review CSVs yourself in a spreadsheet rather than asking Claude to read them back.
- If a step goes off track, `/clear` and restart that step rather than arguing it back into line.
