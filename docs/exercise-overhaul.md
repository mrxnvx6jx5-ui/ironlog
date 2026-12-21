# IronLog exercise overhaul: prompt sequence

Save this file in the repo as `docs/exercise-overhaul.md`. Every prompt below points Claude Code back to it, so you don't have to paste the ground rules each time.

Run each step in a fresh Claude Code session (`/clear` first). Each step ends at a stop point. Don't start the next step until you've checked the current one.

---

## Ground rules (apply to every step)

1. **Historical data is untouchable.** Never delete, rename, merge or change the `id` of an exercise row. Never update, delete or repoint any row in a table that references exercises (workout logs, sets, PRs, templates, favourites, or anything else with an exercise foreign key).
2. **Additive changes only.** New data goes in new columns or new tables. Existing columns are not overwritten or dropped. Old descriptions and video IDs stay where they are until I explicitly approve removing them in a later cleanup.
3. **Every schema change is a migration file** that is reversible (includes a down/rollback) and is shown to me before it runs.
4. **Run `verify-history` before and after any database change.** The before and after output must be identical. If it isn't, stop, roll back, and tell me.
5. **Work on a branch**, not main. Commit at the end of each step with a clear message.
6. **Dry run first.** Any script that writes to the database must support a `--dry-run` flag and be run that way first, with output shown to me.
7. **Stop at the stop point.** Don't continue into the next step.

---

## Step 0: Safety baseline

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 0: Safety baseline. Make no changes to existing data.

1. Create a branch called exercise-overhaul.
2. Find every table and column that references exercises (foreign keys and any columns holding exercise IDs or names without a formal FK). List them for me.
3. Tell me exactly how to take a full database backup for this project (Supabase dashboard backup and/or pg_dump command). Don't run anything destructive.
4. Write scripts/verify-history (SQL or TS, whichever suits the project) that outputs:
   - total exercise count
   - for each exercise_id: count of rows in every referencing table
   - total row count of every referencing table
   - orphan check: rows referencing an exercise_id that doesn't exist
   - a single checksum/hash of the above so before/after can be compared at a glance
5. Run it and save the output to docs/baseline-history.txt.
6. Export the current exercises table to docs/exercises-before.csv.

Stop point: show me the list of referencing tables, the backup instructions, and the baseline summary. Wait for me to confirm the backup is done.
```

---

## Step 1: Descriptions

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 1: Descriptions.

Part A: matching (no database writes)
1. Download the free-exercise-db dataset (github.com/yuhonas/free-exercise-db, dist/exercises.json) into data/free-exercise-db/. Don't commit it if it's large; add to .gitignore and note where it came from.
2. Write scripts/match-exercises that matches each of our exercises to the dataset:
   - exact match on normalised name (lowercase, strip punctuation, singular/plural, "db"/"dumbbell", "bb"/"barbell" etc.)
   - then fuzzy match with a score
   - output docs/exercise-matches.csv with: our_id, our_name, match_id, match_name, score, status (exact / fuzzy / none)
3. Don't use an LLM for matching. This is a deterministic script.

Stop point A: show me the counts by status and the fuzzy and unmatched rows. I'll correct the CSV by hand.

Part B: content (after I've reviewed the CSV)
4. Create a migration for a new table exercise_content (exercise_id FK, cues text[] or jsonb, common_mistake text, primary_muscles, secondary_muscles, source, source_id, updated_at). Do not touch the exercises table.
5. Write scripts/rewrite-descriptions that, for each confirmed match, takes the dataset instructions and rewrites them into:
   - 3 to 5 short cues, plain Australian English, second person, no fluff
   - 1 common mistake
   Use the Anthropic API with claude-haiku (key from env, never committed), batches of 20, JSON output validated against a schema, retry on invalid JSON. Cache results to data/rewrites.json so a re-run doesn't re-spend tokens.
   If I have no API key set, stop and tell me instead of doing it in-session.
6. Run with --dry-run, show me 10 random samples, then wait.
7. After I approve, run verify-history, insert into exercise_content, run verify-history again and show me the comparison.
8. Update the UI to read from exercise_content, falling back to the old description when no row exists.

Stop point B: verify-history comparison, list of exercises still on fallback, commit.
```

---

## Step 2: Animation rig and first 3 patterns

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 2: Animation rig. No database changes in this step.

1. Find the app's existing colour tokens (CSS variables, Tailwind config or theme file). List what you'll use for body fill, prop fill and background.
2. Build an ExerciseAnimation React component:
   - SVG silhouette built from segments: head, torso, pelvis, upper arm, forearm, hand, thigh, shin, foot, each rotating around a joint
   - two body shapes, male and female, sharing the same joint structure (different proportions and outline only)
   - props: pattern, body ('male' | 'female'), prop ('none' | 'barbell' | 'dumbbell' | 'kettlebell' | 'cable' | 'bench'), size
   - colours only from CSS variables, no hardcoded hex values
   - side-on view
   - respects prefers-reduced-motion (show a static mid-rep pose)
   - no new animation libraries unless you justify it; requestAnimationFrame or CSS is fine
3. Define a keyframe format in src/animations/patterns/*.json: a short list of keyframes, each with time (0 to 1) and joint angles in degrees, plus loop duration. Document the angle conventions in a comment.
4. Create the first 3 patterns: squat, hip hinge (deadlift), vertical press (overhead press). Joint angles must be physically plausible: feet stay planted, bar path roughly vertical, spine neutral in the hinge.
5. Add a dev-only preview page showing every pattern in both bodies and with each relevant prop, side by side.

Stop point: tell me the preview URL. I'll review the look before we do anything else.
```

---

## Step 3: Mapping and remaining patterns

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 3: Mapping and remaining patterns. This step touches the exercises table, so ground rules 1 to 4 are critical.

Part A: mapping (no database writes)
1. Write scripts/map-patterns that proposes, for each exercise: movement_pattern (one of: squat, hinge, lunge, horizontal_push, vertical_push, horizontal_pull, vertical_pull, curl, extension, raise, carry, core, other) and equipment_prop.
   Use rules on name and equipment first. Only send ambiguous ones to claude-haiku, in one batch, cached.
2. Output docs/pattern-map.csv: exercise_id, name, movement_pattern, equipment_prop, method (rule / llm), confidence.
3. Separately, report any exercises that look like duplicates of each other (e.g. "DB Bench Press" and "Dumbbell Bench Press"). Report only. Do not merge, delete or repoint anything. We'll decide on duplicates separately, if at all.

Stop point A: show me counts per pattern, all 'other' rows, all llm rows and the duplicates report. I'll edit the CSV.

Part B: write the mapping (after I approve)
4. Migration: add nullable columns movement_pattern and equipment_prop to exercises (or a separate exercise_animation table if that's cleaner; tell me which and why). Nothing else on exercises changes.
5. Run verify-history, apply mapping with --dry-run, show me the diff, then apply for real, run verify-history again and show the comparison. Must be identical.

Part C: remaining patterns
6. Build the remaining patterns in batches of 3 using the Step 2 format. After each batch, stop and give me the preview URL.
7. Wire ExerciseAnimation into the exercise detail screen. Exercises with no pattern or 'other' show nothing (no broken placeholder).
8. Add a body preference (male/female) to user settings if a settings table exists; otherwise store locally. Ask me before adding a column.

Stop point C: final verify-history comparison, list of exercises without an animation, commit.
```

---

## Step 4: Videos

```
Read docs/exercise-overhaul.md and follow its ground rules. This is Step 4: Videos.

1. Audit every existing YouTube video reference. Check each with the YouTube oEmbed endpoint (no API key needed). Output docs/video-audit.csv: exercise_id, name, video_id, status (ok / unavailable), video_title.
2. Flag likely mismatches: video title doesn't contain the exercise name or a close variant.

Stop point A: show me the counts and the flagged list. I'll decide between Option A and Option B.

Option A: keep videos
3. Write scripts/find-videos using the YouTube Data API (key from env) that searches "<exercise name> form" restricted to this channel whitelist: [I'll supply]. Max 1 search per exercise, only for exercises that are unavailable or flagged. Cache results.
4. Output docs/video-candidates.csv with top 3 candidates per exercise for me to pick from by hand.
5. After I've picked, add a new column video_id_verified (don't overwrite the old one), apply with --dry-run first, verify-history before and after.
6. UI uses video_id_verified only. Unverified exercises show no video.

Option B: drop videos
3. Hide the video UI behind a feature flag set to off. Don't drop the column or delete any data.

Stop point: commit, summary of what's showing for each exercise (animation / video / both / neither).
```

---

## Later: cleanup (not now)

Only after a few weeks of the new content working. Removing old description or video columns is a separate migration that I'll ask for explicitly, after a fresh backup and verify-history check.

---

## Keeping token use down

- Fresh session per step (`/clear`). Long sessions re-read the whole history on every turn.
- Point at this file; don't paste rules into the chat.
- Bulk content work goes through scripts calling Haiku with caching, not through the Claude Code conversation.
- Review CSVs yourself in a spreadsheet rather than asking Claude to read them back to you.
- If a step goes off track, `/clear` and restart that step rather than arguing it back into line.
