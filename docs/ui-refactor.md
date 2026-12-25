# IronLog mobile UI refactor

Save this file in the repo as `docs/ui-refactor.md`. Run one step per fresh Claude Code session, using the prompts at the bottom. Every step ends at a stop point.

Findings below were read from `main` at commit `4ca9e80` (23 Dec 2026). They come from code, not from a running app. Re-check line-level details before editing.

---

## Role

You are a senior Google UI designer specialising in Material Design 3, and you write production React and TypeScript. You also know iOS conventions well. Use Material 3 for structure, touch targets, component behaviour, states and accessibility. Where it conflicts with what an iPhone user expects, follow iOS. Where it conflicts with the brand, follow the brand.

## The app

IronLog (shown to users as GymClub.app) is a workout logger, used in Safari on an iPhone. The user is mid-session: one hand, sweaty fingers, phone on a bench, glancing for two seconds between sets.

Top tasks, in priority order:

1. Log a set: check the prefilled reps and load, adjust if needed, tick it, see the rest timer.
2. Start today's session from `/today`.
3. See what is left, and move to the next exercise or section.

When two screens or features compete for effort, `/log` wins.

## Target sizes (CSS px)

| Size | Device | Requirement |
|---|---|---|
| 375 x 667 | iPhone SE 2 and 3 | Primary design target |
| 375 x 812 | iPhone 13 mini | Primary design target |
| 320 x 568 | SE with Display Zoom | Usable, no horizontal page scroll |
| 430 x 932 | Large iPhone | No regression |
| 667 x 375 | SE landscape | No regression to `useCompactLandscape` behaviour |
| 1280 x 800 | Desktop | No regression |

Safari's toolbars reduce the visible height, so also check 375 x 550.

## Known problems

Contrast ratios are calculated from the hex tokens. WCAG AA needs 4.5:1 for normal text.

| # | Where | Problem | Effect |
|---|---|---|---|
| 1 | `log/page.tsx`, `cellInput` | Reps and load inputs are 14px | iOS Safari zooms the page on focus, on the most-used control in the app |
| 2 | `log/page.tsx`, reps, load and distance inputs | No `inputMode` | Opens the full keyboard instead of a number pad |
| 3 | `log/page.tsx`, set row | Tick is 36px, with a 28px-wide remove control 6px away | A missed tick can delete the set. `removeSet` has no undo |
| 4 | `log/page.tsx`, `stepBtn` | Rest, time and distance steppers are 26px (30px for rounds) | Hard to hit mid-session |
| 5 | `log/page.tsx`, exercise card header | Name, tags and REST stepper share one row | Long exercise names get squeezed at 375px |
| 6 | `log/page.tsx`, rest bar | Fixed to the bottom with no safe-area inset. Page clearance is hard-coded at 110px | Can collide with the home indicator |
| 7 | `log/page.tsx`, "Next section" and "End workout" | Sit at the end of the scroll | Out of thumb reach until you scroll |
| 8 | `AppHeader.tsx` | All ten destinations sit behind a 34px avatar at top right | Hardest place to reach, and nothing shows where you are |
| 9 | `AppHeader.tsx` | "New program" is the only visible action | An occasional task holds the most prominent spot |
| 10 | `today/page.tsx`, session card | "Add to calendar" and "Start" sit beside the session name and don't shrink | Name is squeezed and Start doesn't stand out |
| 11 | `ds/Button.tsx`, primary | Bone on Ochre is 2.59:1 | Fails AA |
| 12 | `ds/Button.tsx`, secondary | Bone on Eucalypt is 3.77:1 | Fails AA |
| 13 | `--color-text-muted` | 3.04:1 on the canvas, 3.57:1 on Bone | Fails AA, often at 10 to 12px |
| 14 | `ds/Input.tsx` | Fields are 15px | Same iOS zoom problem as #1 |
| 15 | `ds/Button.tsx`, `sm` | About 34px high, and used for main actions such as Start | Under the 48px target |
| 16 | Most screens | `100vh`, and no `viewport` export in `app/layout.tsx` | Page is taller than the visible area. Safe-area insets have no effect |

## Design decisions

**Brand**
- RI Digital tokens remain the source of truth for colour, type, radius and elevation. `src/styles/ds/{colors,typography,spacing,shape,motion}.css` say "Do not hand-edit". Don't.
- Put app-level overrides in a new file, `src/styles/ds/ironlog-mobile.css`, following the pattern and comments of `ironlog-status.css`.
- Do not introduce Material's default palette, Roboto, ripples, tonal elevation or a Material library.
- Do not add dark mode.

**Contrast**
- Primary button text becomes `--bark-950` on Ochre (4.92:1). The active section tab already uses this pairing. Check the hover state too: do not assume it passes.
- Secondary button background becomes `--eucalypt-dark` (5.79:1 with Bone).
- Small muted text becomes `--color-text-secondary` (5.78:1 on the canvas).
- These change the look of every screen, so show me before and after images before going further.

**Touch and type**
- Interactive targets are at least 48 x 48px, with 8px between neighbours. The visible shape may be smaller if the hit area is not, but hit areas must not overlap.
- Text inputs are at least 16px. Never disable pinch zoom to avoid the iOS focus zoom.
- Text needed during a workout is at least 14px. Nothing on user-facing screens is below 12px.

**The set row**
- Row contents: set label, reps, load, tick. Nothing else.
- Move remove out of the row, away from the tick. Propose one visible method, such as an "Edit sets" toggle on the card. Swipe may supplement it but not replace it.
- Removing a set shows an Undo message for at least 5 seconds. Undo restores the set's exact values and position, including both sides of a per-side pair.
- `inputMode="decimal"` for load, `"numeric"` for reps and distance. First confirm no valid value needs other characters.
- A done set must be recognisable without relying on colour.
- The rest, time and distance settings get their own line, or collapse behind a labelled control. The exercise name gets the full card width.

**During a workout**
- One bottom bar, respecting the safe area. While resting it shows the countdown, minus 15, plus 15 and Skip. Otherwise it shows the next useful action, such as Next section or End workout.
- The bar must not cover the focused input when the keyboard is open.
- Page clearance comes from the bar's real height, not a fixed number.
- Use bottom sheets for the picker and overview on phones. Confirmations stay as centred dialogs.

**Navigation**
- Add a labelled bottom navigation bar on phones: Today, Calendar, History, More. "More" holds everything else in the current menu. Nothing gets lost.
- Hide it on `/log`, where the workout bar has that space, and on login and onboarding.
- Mark the current destination with `aria-current="page"`.
- Use real links so Back and iOS edge-swipe work. Preserve the `popstate` leave guard on `/log`.
- "New program" moves to Calendar and More.

**Today**
- Start is the dominant action: full width, on its own line under the session name.
- "Add to calendar" becomes a secondary text action.

## Rules

- **Never write to live data.** Assume `.env.local` points at the live Supabase database. Don't start, tick, save or finish a session against it. Don't run anything in `scripts/` or `prisma/`.
- No changes to `src/app/api`, `src/lib/supabase`, `src/proxy.ts`, the Prisma schema, or stored data formats, including the saved-progress snapshot and its version.
- Preserve autosave, resume, wake lock, rest sounds, supersets, per-side sets, timed and distance work, AMRAP and interval rounds, travel mode and Malvern FC sessions.
- No new dependencies without asking.
- Admin screens are out of scope, except for changes they inherit from shared components.
- `log/page.tsx` is 2,322 lines. Extract only the pieces you are changing (set row, exercise card header, bottom bar) into `src/components/app/log/`. Keep state where it is. Do not rewrite the page.
- Next.js here is 16.5. Follow `AGENTS.md` and read the bundled docs before using framework APIs.
- If a test fails because of an intended label or layout change, explain it before editing the test. Never weaken a test to make it pass.
- Australian English in app copy. Plain wording, no filler.
- I'm not a developer. When I need to do something, tell me exactly where (Mac Terminal, VS Code terminal or browser), what success looks like, and what failure looks like.

## Checks for every step

1. Run `pnpm lint`, `pnpm tsc --noEmit`, `pnpm test` and `pnpm build`.
2. Take screenshots of changed screens at the target sizes, using the preview pages from Step 0.
3. Measure changed controls in the browser. Report any target under 48px or input under 16px.
4. Report what you could not verify. Desktop browser emulation does not prove iOS keyboard, zoom, toolbar or safe-area behaviour, so give me a short checklist to try on a real iPhone.

Work on a branch per step and open a pull request. Do not merge.

---

# Prompts

## Step 0: Audit and preview pages

```text
Read docs/ui-refactor.md and follow it. Do Step 0 only.

1. Confirm or correct each item in "Known problems" against the current code. Add anything you find that affects the top 3 tasks.
2. Create dev-only preview pages under src/app/dev/ for Today and the workout log, following the existing exercise-animations page: 404 in production, no sign-in, no user data. Render the real components with invented data and stub every network call so nothing reaches Supabase. If a stub is missing, the request must fail, not fall through to the real API.
3. Cover these workout states: normal sets, long exercise name, superset, per-side, timed, distance, AMRAP, resting, a failed save, and all sets done.
4. Take "before" screenshots at the target sizes. Count the taps for each top 3 task.
5. Give me the corrected problem table, the screenshots and any design decision you disagree with, with reasons.

Do not change any user-facing screen. Stop and wait for my approval.
```

## Step 1: Shared foundations

```text
Read docs/ui-refactor.md and follow it. Do Step 1 only.

Fix problems 11 to 16: contrast, input size, button height, visible-height units, and the viewport export with viewport-fit=cover. Add ironlog-mobile.css. Change shared components rather than patching individual screens. Audit every use of the "sm" button and list any layout that breaks when it gets taller.

Run the checks. Show me before and after screenshots, open a pull request, then stop.
```

## Step 2: Workout log

```text
Read docs/ui-refactor.md and follow it. Do Step 2 only.

Fix problems 1 to 7 on /log, following "The set row" and "During a workout". Work in this order, with a commit after each:
a) set row and inputs
b) remove with undo
c) exercise card header and steppers
d) bottom bar

Add tests for: undo restoring exact values and position, undo on a per-side pair, and saved progress being correct after a remove and after an undo.

Check every workout state from Step 0. Compare tap counts with the "before" figures: none may increase for the top 3 tasks. Open a pull request, then stop.
```

## Step 3: Navigation and Today

```text
Read docs/ui-refactor.md and follow it. Do Step 3 only.

Fix problems 8 to 10. Add the bottom navigation bar, simplify AppHeader and rework the Today session card. List every destination in the old menu and where it lives now. Check Back behaviour, including leaving a workout in progress.

Run the checks, open a pull request, then stop.
```

## Step 4: Remaining screens

```text
Read docs/ui-refactor.md and follow it. Do Step 4 only.

Review these user-facing screens at 320 and 375 wide: Calendar, Manage programs, Generate, Freestyle, History, Exercise history, Import, Personal bests, Workout summary, Program summary, Round timer, Preferences, Programming, Malvern FC, Archived, Login and Onboarding.

First give me a table of problems ranked by effect on the user. Wait for my approval, then fix only what I approve. Finish with a final report: tap counts before and after, files changed, checks run, and anything still unverified.
```
