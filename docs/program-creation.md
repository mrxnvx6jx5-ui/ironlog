# IronLog: sessions per week and exercise types in program creation

Save this file in the repo as `docs/program-creation.md`. Run one step per fresh Claude Code session, using the prompts at the bottom. Every step ends at a stop point.

Written against `main` at commit `4ca9e80` (23 Dec 2026). Confirm the code still matches before editing.

---

## Role

You are a senior product engineer on this Next.js, Supabase and Claude API app. You understand strength programming well enough to notice when a rule written for lifting makes no sense for yoga or cardio.

## Problem

The New program screen (`/generate`) asks for a goal, block length, focus text and speed. It does not ask how many sessions a week, or what kinds of training.

What the code does now:

| Area | Current behaviour |
|---|---|
| Sessions per week | Saved as `daysPerWeek` in Training preferences and sent to the AI. Not shown or changeable on the New program screen |
| Session count | The AI is told to return that number. Nothing checks that it did |
| Exercise types | No setting. `trainingQualities` is close but different: it says what to improve, not what kind of session to do |
| Coaching rules | Every session must have a "Main lift" section with ramp-up sets. A yoga or cardio session can't follow this |
| Cardio rule | Dedicated cardio is allowed only for certain qualities or goals |
| Exercise list sent to the AI | Shows muscle and equipment, not category, so the AI can't see which entries are cardio or mobility |
| Bad input | If the request fails validation, the route ignores it and generates with defaults. The athlete pays for a program they didn't ask for |

**The library is the main gap.** The most recent export in the repo (`docs/animation-map.csv`, 876 exercises) has a good range of weights and stretches and a small set of cardio. It has nothing named as yoga, Pilates or HIIT. The AI may only pick from the library, so adding buttons without adding exercises would produce stretching labelled as yoga. Confirm this against the live library in Step 1.

## Exercise types

Multi-select. At least one is required.

| Type | Which library exercises qualify |
|---|---|
| Weights | Resistance and Olympic lifting categories |
| HIIT | Cardio, conditioning, plyometric and suitable bodyweight exercises. HIIT is a format, so deliver it as `interval` or `amrap` sections |
| Cardio | Cardio category, as steady or tempo work |
| Yoga | Tagged yoga |
| Pilates | Tagged Pilates |
| Mobility | Mobility category |
| Plyometrics | Plyometric category |

- Keep one definition in `src/lib/programs/training-types.ts`: ids, labels, and a function that says whether an exercise qualifies. The screen, API and prompt all use it.
- Check the live category values first. The exercise overhaul changed some of them.
- An exercise can qualify for more than one type.

## What to build

### New program screen

Order: sessions per week, exercise types, block length, goal, focus, speed.

- **Sessions per week:** 1 to 7, using minus and plus buttons. Prefilled from Training preferences.
- **Exercise types:** multi-select chips in the existing style. Prefilled from Training preferences. If nothing is saved, preselect Weights.
- Changes here apply to this program only. Say so, with a link to Training preferences to change the usual settings.
- If the athlete picks more types than sessions, say: "Some sessions will combine types." This is allowed.
- If a type has too few exercises for their equipment, disable it and say why before they pay for a generation. Start with a minimum of 8 and keep the number as a constant.
- Disable Generate until preferences have loaded. If they can't load, show an error rather than guessing.
- Show the choices above the button: "4 sessions a week: Weights, Yoga".
- After a failed generation, keep everything the athlete entered.

### Training preferences and onboarding

Add "Usual exercise types" beside the existing days-per-week setting. Rename that label to "Sessions per week" everywhere. Keep the `daysPerWeek` column name.

Make the difference from "training qualities" clear in the labels: types are what you do, qualities are what you want to improve.

### Draft preview

Show the session count and type tags for each session, so the athlete can check before accepting.

## Generation rules

- Add `sessionsPerWeek` and `trainingTypes` to the request. Return 422 for invalid input instead of falling back to defaults.
- Choices on the screen override saved preferences. Send one session count to the AI, never two that disagree.
- Put these choices in the user message, not the system prompt, so the cached prompt isn't changed for each request.
- Limit the exercise list to the chosen types, plus mobility for warm-ups. Add a short type label to each line.
- Each section the AI returns must state its `trainingType`.

**Changes to `methodology.ts`**
- The main lift, ramp-up sets, twice-weekly muscle frequency, weekly set targets and near-PR rules apply only to weights sessions.
- Replace the cardio restriction: if HIIT or Cardio is chosen, include it. If not, don't.
- Add short session structures for yoga, Pilates, mobility, cardio and HIIT. Each has a warm-up or gentle start, main work and an easy finish.
- Held poses use `durationSeconds`. Never invent loads for them.
- Progress non-lifting work through time, difficulty or density, not kilos.
- Order the sessions so hard ones aren't back to back where possible, using the days in `weekdayLayout`.
- Injuries, health conditions, age rules and equipment limits still apply to every type and override the athlete's type choices.
- If types and `trainingQualities` conflict, types win.
- Remove the matching "every session must have a Main lift" instruction from the route's own prompt text.

**Checks before a draft is shown**
1. The number of sessions equals the number requested.
2. Every chosen type appears in at least one section other than a warm-up or cool-down.
3. No section uses a type that wasn't chosen, except mobility in a warm-up or cool-down.
4. Every exercise qualifies for its section's type.

If a check fails, reject the draft the same way the existing AMRAP check does, and say what went wrong in plain words. Do not silently trim or relabel. Do not retry automatically, because each attempt costs money.

## Data changes

| Table | Column | Purpose |
|---|---|---|
| `UserPreferences` | `trainingTypes` text array, default empty | Usual types |
| `LibraryExercise` | `disciplines` text array, default empty | `yoga` and `pilates` tags only. Other types come from category |

**New exercises**
- Propose about 25 yoga and 25 Pilates mat exercises that need no equipment, covering beginner to intermediate and including gentle options.
- Before adding any, check for matches in the library, including archived ones. Tag an active match instead of creating a duplicate.
- Mark new rows `source = 'custom'`. Leave video and art empty rather than guessing a link.
- Give me the list as a table to approve: name, type, muscle group, level, held or repeated, instructions, and who should avoid it.
- This is a deliberate exception to the rule that GitHub is the only source of library exercises. Record it in `docs/exercise-overhaul.md`.

## Rules

- **Never write to live data.** Assume `.env.local` points at the live database. I apply SQL myself in the Supabase SQL editor. Never run `prisma migrate`.
- Provide a rollback file for each migration. The library rollback archives the new rows and never deletes them, because they may have history by then.
- Existing programs, schedules and logged history must not change.
- Stub the Claude API in all tests. Never run a paid generation yourself.
- The GitHub repo is public. Never commit real training or health data.
- No new dependencies without asking.
- Follow `AGENTS.md`: read the bundled Next.js docs before using framework APIs.
- Use existing `ds` components and tokens. Touch targets at least 48px, text inputs at least 16px, works at 320px wide.
- Selected chips must be clear without relying on colour.
- Australian English, plain wording.
- Work on a branch per step and open a pull request. Do not merge.
- Run `pnpm lint`, `pnpm tsc --noEmit`, `pnpm test` and `pnpm build` before each pull request.
- I'm not a developer. When I need to do something, tell me exactly where (Mac Terminal, VS Code terminal, browser), what success looks like, and what failure looks like.

## Out of scope

- Choosing specific weekdays
- Setting an exact number of sessions for each type
- Following a yoga or Pilates class by video
- Changing the AI models or pricing

---

# Prompts

## Step 1: Library and database

```text
Read docs/program-creation.md and follow it. Do Step 1 only.

1. Give me a read-only query to run in the Supabase SQL editor that counts active, unarchived exercises by category and equipment. Wait for my result.
2. Tell me how many exercises qualify for each type with full gym, home and minimal equipment. List any type that falls short.
3. Give me the proposed yoga and Pilates table. Stop and wait for my approval.
4. After approval, build training-types.ts with unit tests, and write the migrations and rollbacks.
5. Walk me through running the "Supabase backup" workflow in GitHub Actions, checking it succeeded, then applying the SQL.
6. Give me a query that confirms the result: new columns exist, the number of exercises per type, and no change to the SetLog and WorkoutLog row counts.

Do not change any screen or the AI route. Open a pull request, then stop.
```

## Step 2: Program generation

```text
Read docs/program-creation.md and follow it. Do Step 2 only.

Update the request validation, exercise list, methodology, prompt text and draft checks. Keep the current screen working until Step 3: if the new fields are missing, use saved preferences, and if no types are saved, use Weights.

Before editing methodology.ts, show me every rule that assumes lifting and what you propose for each. Wait for my approval.

Find anything that assumes every session has a main lift or a weight, including the logger, workout summary, program summary and progression screens. Fix what would break and list the rest.

Test with a stubbed AI reply: correct count, too few and too many sessions, a missing type, a type that wasn't chosen, an exercise that doesn't fit its section, yoga only, one session with three types, seven sessions, invalid input returning 422, and an override beating saved preferences.

Recalculate the cost estimate in ai-cost.ts if the prompt size changes. Open a pull request, then stop.
```

## Step 3: Screens

```text
Read docs/program-creation.md and follow it. Do Step 3 only.

Update the New program screen, Training preferences, onboarding and the draft preview. Make sure existing athletes with no saved types can still save their preferences.

Test: prefilled values, override without changing saved settings, no types selected, more types than sessions, a type with too few exercises, preferences failing to load, and a failed generation keeping the form.

Take screenshots at 320 x 568, 375 x 667 and 1280 x 800 using a dev-only preview page with invented data and stubbed requests. Open a pull request.

Then give me three real generations to try after deployment, with what to check in each:
a) 3 sessions, Weights only
b) 4 sessions, Weights and Yoga
c) 2 sessions, HIIT, Pilates and Mobility
Remind me that each one costs money. Stop.
```
