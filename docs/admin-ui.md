# IronLog: bring the admin area in line with the app

Save this file in the repo as `docs/admin-ui.md`. Run one step per fresh Claude Code session, using the prompts at the bottom. Every step ends at a stop point.

Written against `main` at commit `0fd68cd` (30 Dec 2026), from the code only. Confirm each finding before editing.

---

## Role

You are a senior product engineer and UI designer on this Next.js and Supabase app. The admin area is a working tool for one or two people. Accuracy and safe actions matter more than polish.

## Background

Four pieces of work changed the app but not the admin screens:

| Work | What the admin area missed |
|---|---|
| Exercise overhaul | Archived exercises, where each exercise came from, coaching cues, artwork, hidden videos |
| Mobile UI refactor | `docs/ui-refactor.md` left admin out of scope. It inherited the new buttons and inputs only |
| History weight correction | Nothing needed. Editing another athlete's history from admin stays out of scope |
| Program creation | Exercise types, yoga and Pilates tags, usual exercise types |

## Findings

**Wrong information**

| # | Where | Problem | Effect |
|---|---|---|---|
| 1 | `api/admin/library/route.ts`, GET | Reads the whole library in one request. The database returns at most 1,000 rows by default, and the migrations imply about 1,680 | Exercises late in the alphabet are probably missing, with no warning. Totals are wrong |
| 2 | `admin/library/page.tsx` | "Active" ignores `isArchived` | Archived exercises look available, but the AI and athletes can't use them |
| 3 | `admin/library/new/page.tsx` | Offers the category "core", which `training-types.ts` doesn't count towards Weights | An exercise added there may never be offered to the AI |
| 4 | `admin/library/new/page.tsx` | No way to tag yoga or Pilates | New yoga or Pilates exercises won't count as either |
| 5 | `api/admin/library/route.ts`, POST | Doesn't set `source` | New exercises have no recorded origin. They should be `custom` |
| 6 | `log/page.tsx` | Coaching cues are shown instead of instructions when both exist | Editing instructions alone would change nothing for the athlete |
| 7 | Library list and form | Still show and ask for videos, which are switched off app-wide | Wasted effort, and links known to be unreliable |
| 8 | Coaching list and athlete page | Don't show usual exercise types | You can't see a main input to program generation |
| 9 | `api/admin/coaching/route.ts` | Returns a database error inside a successful response, and the page ignores it | A failure looks like "no athletes" |

**Missing or risky actions**

| # | Where | Problem |
|---|---|---|
| 10 | Library | The API can edit an exercise, but there is no screen for it |
| 11 | Library | Tapping the "Active" label switches an exercise off at once, with no confirmation. A failure shows nothing |
| 12 | Users | Delete takes two taps, doesn't name what will be lost, and doesn't stop you deleting your own account |
| 13 | Users | The sign-in account is deleted before the training data. If the second part fails, the data is left behind with no way to retry from the screen |

**Layout**

| # | Where | Problem |
|---|---|---|
| 14 | Users and Library | Fixed table columns get squeezed on a phone |
| 15 | All admin screens | Each has different links. There is no consistent menu, current page marker or way back to the app |
| 16 | Most admin screens | Use `100vh`. The rest of the app uses `100dvh` |
| 17 | Malvern FC editor | Fields have placeholders but no labels, and the remove button is a bare ✕ |
| 18 | Malvern FC rules | "Requires" checkboxes are small targets |

**Close to breaking:** `/api/library` and `/api/ai` also read the library in one request. They ask for active exercises only, about 920 on the numbers in the repo. Past 1,000, athletes and the AI would silently lose exercises.

## What to build

### Reading the library

- Write one shared helper that reads the library in pages of 1,000, ordered by name and then id. Fetch the next page only when the last one was full.
- Use it in the admin library, `/api/library` and `/api/ai`. Athlete requests must not get slower while they fit in one page.

### Library list

- Each exercise has one status:

| Status | Rule | Action |
|---|---|---|
| Available | Active and not archived | Deactivate |
| Inactive | Not active, not archived | Activate |
| Archived | Archived by the overhaul | None. Read-only |

- Show Available by default, with a count for each status.
- Add filters for exercise type and source. Use `qualifyingTypesFor` from `training-types.ts`. Don't write a second rule.
- Show each exercise's types as tags. Flag available exercises that match no type: "Not used in generated programs".
- If an exercise was renamed in the overhaul, show the old name: "Previously: Barbell Bench Press". Search must find old names too.
- Show whether it has cues and artwork.
- Hide video while `FEATURE_VIDEOS_ENABLED` is off. Don't delete the stored links.
- Show 50 at a time with a "Show more" button.
- ~~In "Suggested additions", hide any that exactly match an available exercise, and show when each was last requested.~~ Removed 2026-12-31: cut for usability — the list added noise to the main screen without earning its place. `GET /api/admin/library/suggestions` and its "Suggested additions" block are gone; re-add if this is wanted again.

### Add and edit an exercise

- One shared form for both. Edit is a new screen at `/admin/library/[id]`.
- Fields: name, category, muscle group, equipment, yoga and Pilates tags, instructions.
- Replace "core" as a category with resistance or mobility, using "core" as the muscle group. First check whether any available exercises use the category "core", and show me before changing how they are treated.
- Show which types the exercise will count towards as the form is filled in. Warn if there are none.
- If it has coaching cues, make those editable, because they are what athletes see. Say so on the form.
- **Name is read-only when editing.** Past workouts keep their own copy of the name, and history and personal bests group by it. Renaming only the library would split them.
- Archived exercises open read-only.
- Check for the same name before saving, including archived and inactive ones, and say which it matches.
- On failure, keep what was typed.

### Coaching

- Show usual exercise types in the athlete list and on the athlete page. If none are saved, show "Weights (default)".
- Use the labels from `training-types.ts`, not the stored ids.
- Label the count "sessions per week", matching the app.
- Explain that an athlete can change both for a single program, so these are their usual settings.
- Return a proper error when the database read fails, and show it.
- The rules shown already come from the live AI instructions and the new sections split correctly. Leave that mechanism alone.

### Users

- Deleting opens a dialog that names the account and says it permanently removes their programs and workout history. Typing the email address enables the button.
- Block deleting your own account, on the server as well as the screen.
- Handle a half-finished delete: say what failed and allow a safe retry. A missing sign-in account must not stop the data being removed on a retry.

### Layout

- Add one shared admin header: Users, Library, Coaching, Malvern FC, and Back to app. Mark the current page with `aria-current`.
- Primary athlete sits under Coaching. Rules sits under Malvern FC.
- Don't show the athlete bottom navigation in admin.
- Add an "Admin" row to `/more` for admins only, decided on the server. Hiding it is a convenience. Every admin route must keep its own check.
- Below 640px, tables become stacked rows showing name, status and the main details. Wider screens keep the table.
- Match the app: `100dvh`, 48px touch targets, 16px inputs, visible labels, nothing below 12px, no horizontal page scroll at 320px.
- Use existing `ds` components and tokens.

## Rules

- **Never write to live data.** Assume `.env.local` points at the live database. Use mocks and invented data for tests and screenshots.
- Never delete a library exercise, and never un-archive one.
- Don't change logged workouts, exercise ids or stored names.
- No database changes should be needed. If you think one is, stop and ask.
- Keep `adminRoute` on every admin API route. Test that signed-out users get 401 and non-admins get 403.
- The GitHub repo is public. Never commit real emails, health details or training data, including in screenshots.
- No new dependencies without asking.
- Follow `AGENTS.md`: read the bundled Next.js docs before using framework APIs.
- Australian English, plain wording.
- Work on a branch per step and open a pull request. Do not merge.
- Run `pnpm lint`, `pnpm tsc --noEmit`, `pnpm test` and `pnpm build` before each pull request.
- I'm not a developer. When I need to do something, tell me exactly where (Mac Terminal, VS Code terminal, browser), what success looks like, and what failure looks like.

## Out of scope

- Repairing exercise names changed by the overhaul. Showing the old name here helps find them, but the repair is a separate job
- Replacing or checking videos
- Editing the AI coaching rules from the browser
- Editing an athlete's workouts or preferences

---

# Prompts

## Step 1: Correct data

```text
Read docs/admin-ui.md and follow it. Do Step 1 only.

1. Confirm or correct each finding against the current code.
2. Give me one read-only query for the Supabase SQL editor that counts library exercises by isActive, isArchived, category and source. Wait for my result, then tell me whether the 1,000-row limit is hiding exercises now.
3. Build the paged library reader and use it in the admin library, /api/library and /api/ai.
4. Update the admin library API: status, types, source, previous name, cues and artwork on read; tags, cues and source on write; reject changes to archived exercises and to names.
5. Fix the coaching error response and add usual exercise types. Fix the user delete safeguards on the server.

Test: 999, 1,000, 1,001 and 1,700 exercises, no duplicates or gaps between pages, a failed second page, an archived edit, a name change, a duplicate name, deleting yourself, a half-finished delete and its retry, and 401 and 403 on every admin route.

No screen changes beyond what is needed to keep the current ones working. Open a pull request, then stop.
```

## Step 2: Library, coaching and users

```text
Read docs/admin-ui.md and follow it. Do Step 2 only.

Build the library list, the shared add and edit form, the coaching changes and the delete dialog.

Create dev-only preview pages with invented data and stubbed requests, following the existing pages in src/app/dev. They must return 404 in production.

Test: each status and its action, searching by an old name, an exercise that matches no type, editing cues, a failed save keeping the form, an athlete with no saved types, and delete staying disabled until the email matches.

Take screenshots at 375 x 667 and 1280 x 800. Open a pull request, then stop.
```

## Step 3: Layout and phone use

```text
Read docs/admin-ui.md and follow it. Do Step 3 only.

Add the shared admin header and the Admin row on /more. Fix the layout on every admin screen, including Malvern FC, Malvern FC rules, sign-in and the "No admin access" page.

Check that a non-admin never sees the Admin row and still gets 403 from the admin API.

Take screenshots of every admin screen at 320 x 568, 375 x 667 and 1280 x 800. Report any touch target under 48px or input under 16px. Open a pull request.

Then give me a short check to do on my iPhone after deployment. Stop.
```
