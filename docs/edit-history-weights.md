# IronLog: correct wrong weights in exercise history

Save this file in the repo as `docs/edit-history-weights.md`. Run one step per fresh Claude Code session, using the prompts at the bottom. Every step ends at a stop point.

Written against `main` at commit `4ca9e80` (23 Dec 2026). Confirm the code still matches before editing.

---

## Role

You are a senior full-stack engineer on this Next.js and Supabase app. You treat logged training history as data that can't be recreated.

## Problem

A mistyped weight, such as 1000 instead of 100, stays in history permanently. There is no way to edit a logged set. The only delete option removes the athlete's entire history.

One bad value affects:
- personal bests, estimated 1RM, averages and the weight chart
- the prefilled load and warm-up ramp next time that session is trained (`/api/sessions/[id]/last-sets`)
- the strength picture sent to the AI when it writes a new program (`/api/ai`)

These are calculated from `SetLog.load` when read, so correcting the row should fix them all. Confirm this. Existing programs keep the target weights they were created with. Do not recalculate them.

## What to build

1. Flag logged weights that are clearly out of line.
2. Let the athlete correct the weight, or confirm it was right.
3. Keep the original value so a correction can be reversed.

Any set can be edited, flagged or not, because detection will miss small errors such as 65 entered for 56.

Nothing is ever corrected automatically.

## Detecting a likely error

Write a pure, unit-tested function in `src/lib/history/anomalies.ts`. No AI calls and no new dependency. Keep thresholds as named constants.

**What to compare**
- Only working sets. Exclude warm-ups and sets with a load of 0.
- Group by exercise name, as the existing personal best code does.
- For rep-based sets, compare estimated 1RM using the existing `epley1RM`. A heavy single is not an error just because it follows sets of ten.
- For timed and distance sets, compare the load itself, and only with sets of the same type.

**Rule A: against nearby sessions**
- Baseline is the median from up to 5 sessions before and 5 after, excluding the set's own workout. This allows for getting stronger over time, and still catches a workout where every set is wrong.
- Requires at least 3 other sessions.
- Starting thresholds: flag at 1.5 times the baseline or more, or 0.4 times or less.

**Rule B: within one workout**
- Used when Rule A doesn't have enough sessions.
- Requires at least 2 other working sets of that exercise.
- Flag at 3 times the median of the other sets or more, or one third or less.

**Suggested value**
- Offer one only if a common slip lands within 15% of the baseline: an extra digit (divide by 10), a missing digit (multiply by 10), or pounds entered as kilos (divide by 2.2046, rounded to 0.5).
- If more than one fits, or none does, offer no suggestion.

These thresholds are a starting point, not tested values. Step 1 checks them against real history.

**Do not flag** sets already corrected or confirmed.

## Data changes

Add three nullable columns to `SetLog`:

| Column | Type | Meaning |
|---|---|---|
| `originalLoad` | double precision | The value first logged. Null means never corrected |
| `loadCorrectedAt` | timestamptz | When it was last corrected |
| `loadConfirmedAt` | timestamptz | When the athlete said a flagged value was right |

- Write `prisma/migrations/add_setlog_load_correction.sql` and a rollback file, and update `schema.prisma`. The rollback must warn that it discards the original values.
- Never run `prisma migrate`. I apply SQL myself in the Supabase SQL editor.
- Columns are used instead of a separate audit table so the new weight and the original are saved in one update. One can't be saved without the other.
- `originalLoad` is set on the first correction only. Later corrections must not overwrite it.
- Confirm the backup and restore scripts carry the new columns.

## API

**`GET /api/history`** currently leaves out the set id and the warm-up flag. Add `id`, `warmup`, `durationSeconds`, `distanceMeters`, `originalLoad` and `loadConfirmedAt`.

**`PATCH /api/workouts/[id]/sets`** is new. `[id]` is the workout log. It supports three actions:

| Action | Input | Result |
|---|---|---|
| `correct` | set ids, expected current load, new load | Updates the load and records the original |
| `confirm` | set ids, expected current load | Records that the value is right |
| `restore` | one set id, expected current load | Puts the original back, clears `originalLoad` and `loadCorrectedAt`, and allows flagging again |

Requirements:
- Use `authedRoute`, `parseBody` and Zod, like the other routes.
- The service-role client bypasses row-level security. Check that the workout belongs to the signed-in user first, then limit every `SetLog` query to that workout id. Return 404 for someone else's workout.
- New load must be a number from 0 to 1000.
- Update only where the load still equals the expected value. If anything doesn't match, change nothing and return 409.
- Correcting several sets at once is allowed only when they share the same current load and none has been corrected before. Use a single update.
- Only the three new columns and `load` may change. Never touch reps, dates, set numbers, exercise links or other rows.

## Screens

**Exercise history (`/history/exercise/[name]`)**
- If anything is flagged, show a notice above the stats: "1 set looks wrong. It may be affecting your personal best."
- Each set in the session list becomes a button. Flagged sets have a text label, not just a colour.
- Mark corrected sets as "Edited".

**Edit sheet**
- Shows exercise, date, set number, reps and the current weight.
- When flagged, says why in plain words: "1000 kg is about 10 times your usual weight for this exercise."
- Has one weight field, and a "Use 100 kg" button if there is a suggestion. Don't fill the field in automatically.
- If other sets in that workout qualify, offer "Also change the 2 other sets logged at 1000 kg". Off by default.
- Before saving, shows the change and its effect: "1000 kg to 100 kg. Heaviest: 1000 kg to 120 kg."
- Actions are Save, "This weight is right" (flagged sets only), "Restore original" (corrected sets only) and Cancel.
- After saving, refreshes the stats, chart and flags. On failure, keeps the typed value and says what happened.
- For a 409: "This set has changed since you opened it. Reload and try again."

**History (`/history`)**
- If anything is flagged, show one line listing the affected exercises, each linked to its page. Show nothing otherwise.

**Style**
- Use the existing `ds` components and tokens. Weights are per hand for dumbbells and kettlebells, so label the field to match how it was logged.
- Weight field at least 16px with `inputMode="decimal"`. Touch targets at least 48px. Works at 320px wide with the keyboard open.
- Australian English, plain wording.

## Related bug to fix

`/api/history` returns warm-up sets without marking them. The exercise page therefore includes them in "Lifts recorded" and "Avg lift weight", although the schema says readers must exclude them. Fix this in its own commit. Check every user of `HistorySet`, and show me which displayed numbers change.

## Out of scope

- Editing reps, RPE, time, distance or dates
- Adding or deleting sets
- Editing another athlete's history from the admin screens
- Changing program targets
- Warning about odd weights while logging. This is worth doing next because it stops the error at the source, but it is a separate change

## Rules

- **Never write to live data.** Assume `.env.local` points at the live database. Use mocks and invented data for all tests and screenshots.
- **The GitHub repo is public.** Never commit, or put in a pull request, any real training data or report output.
- No new dependencies without asking.
- Follow `AGENTS.md`: read the bundled Next.js docs before using framework APIs.
- Work on a branch per step and open a pull request. Do not merge.
- Run `pnpm lint`, `pnpm tsc --noEmit`, `pnpm test` and `pnpm build` before each pull request.
- I'm not a developer. When I need to do something, tell me exactly where (Mac Terminal, VS Code terminal, browser), what success looks like, and what failure looks like.

---

# Prompts

## Step 1: Detection, checked against real history

```text
Read docs/edit-history-weights.md and follow it. Do Step 1 only.

1. Confirm that personal bests, the chart, prefill and the AI strength summary are all calculated from SetLog.load when read. List anything that stores its own copy.
2. Build and unit test src/lib/history/anomalies.ts. Cover: extra digit, missing digit, pounds as kilos, steady progress over a year, a deload week, a heavy single after high reps, a whole workout logged wrong, too little history, per-side sets, timed sets, warm-ups, zero loads, and sets already corrected or confirmed.
3. Write a read-only script that runs it over my own history only, not other athletes'. Print to the terminal and write no file. Read in pages so nothing is cut off at 1,000 rows.
4. Ask before running it. Then show me each flagged set: exercise, date, reps, load, baseline, rule and suggestion.
5. Ask me which flags are real errors. Recommend threshold changes from my answers, preferring a few missed errors over many false alarms.

No database changes and no screens. Open a pull request without any real data in it, then stop.
```

## Step 2: Database and API

```text
Read docs/edit-history-weights.md and follow it. Do Step 2 only.

1. Write the migration, the rollback and the schema change. Then stop and walk me through, in order:
   a) running the "Supabase backup" workflow in GitHub Actions and checking it succeeded
   b) running scripts/verify-history.ts and keeping the output outside the repo
   c) applying the SQL in the Supabase SQL editor
   d) running verify-history again and comparing. If ids, counts or the checksum differ, stop
2. Once I confirm, update GET /api/history and build the PATCH route.
3. Test: another user's workout, a set id from a different workout, a stale expected load, invalid loads, correcting twice keeps the first original, restore, confirm, several sets at once, and that no other column changes.
4. Fix the warm-up bug in a separate commit and show me which numbers change.

The new columns must exist in the live database before this code is deployed, or history will fail to load. Say so at the top of the pull request. Open it, then stop.
```

## Step 3: Screens

```text
Read docs/edit-history-weights.md and follow it. Do Step 3 only.

Build the exercise history changes, the edit sheet and the /history line. Use a dev-only preview page with invented data and stubbed requests, following src/app/dev/exercise-animations.

Test: flagged and unflagged edits, using a suggestion, changing several sets, confirming, restoring, a failed save, a 409, and stats updating after a save. Check keyboard and screen reader use.

Take screenshots at 320 x 568, 375 x 667 and 1280 x 800. Open a pull request.

Then give me a short check to do on my iPhone after deployment: correct one real error from Step 1, and confirm the personal best, chart and next session's prefilled weight are all right. Stop.
```
