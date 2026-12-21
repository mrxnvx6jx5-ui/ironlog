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

## Step 3: Animation rig and first 3 patterns

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 3: Animation rig. No database changes in this step.

1. Find the app's existing colour tokens (CSS variables, Tailwind config or theme file). List what you'll use for body fill, prop fill and background.
2. Build an ExerciseAnimation React component:
   - SVG silhouette built from segments: head, torso, pelvis, upper arm, forearm, hand, thigh, shin, foot, each rotating around a joint
   - two body shapes, male and female, sharing the same joint structure (different proportions and outline only)
   - props: pattern, body ('male' | 'female'), prop ('none' | 'barbell' | 'dumbbell' | 'kettlebell' | 'cable' | 'bench'), size
   - colours only from CSS variables, no hardcoded hex values
   - side-on view
   - respects prefers-reduced-motion (static mid-rep pose)
   - no new animation libraries unless you justify it; requestAnimationFrame or CSS is fine
3. Define a keyframe format in src/animations/patterns/*.json: keyframes with time (0 to 1) and joint angles in degrees, plus loop duration. Document angle conventions in a comment.
4. Create the first 3 patterns: squat, hip hinge (deadlift), vertical press (overhead press). Angles must be physically plausible: feet planted, bar path roughly vertical, neutral spine in the hinge.
5. Add a dev-only preview page showing every pattern in both bodies and with each relevant prop.

Stop point: give me the preview URL. I'll review the look before anything else.
```

---

## Step 4: Pattern mapping and remaining patterns

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 4: Pattern mapping. Additive columns only.

Part A: mapping (no database writes)
1. Write scripts/map-patterns that proposes movement_pattern (squat, hinge, lunge, horizontal_push, vertical_push, horizontal_pull, vertical_pull, curl, extension, raise, carry, core, other) and equipment_prop for every exercise where is_archived = false.
   Use the GitHub fields first (force, mechanic, equipment, primary_muscles, category, name). Only send the ambiguous remainder to claude-haiku, in one batch, cached.
2. Output docs/pattern-map.csv: exercise_id, name, movement_pattern, equipment_prop, method (rule / llm), confidence.

Stop point A: counts per pattern, all 'other' rows, all llm rows. I'll edit the CSV.

Part B: write the mapping (after I approve)
3. Migration: add nullable movement_pattern and equipment_prop to exercises. Nothing else changes.
4. verify-history, apply with --dry-run, show diff, apply, verify-history. Must match.

Part C: remaining patterns
5. Build the remaining patterns in batches of 3 using the Step 3 format. After each batch, stop and give me the preview URL.
6. Wire ExerciseAnimation into the exercise detail screen. No pattern or 'other' shows nothing, not a broken placeholder.
7. Body preference (male/female): store in user settings if a settings table exists, otherwise locally. Ask before adding a column.

Stop point: final verify-history, list of active exercises without an animation, commit.
```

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
