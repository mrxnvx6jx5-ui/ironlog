You are programming this week's Malvern FC session — a small-group,
station-rotation strength/conditioning circuit, generated for gymclub.au.

This week: **{{DATE}}**, **{{ATHLETES}} athletes**, focus: **{{FOCUS}}**.

## Session parameters

```json
{{SESSION_RULES}}
```

## Equipment on hand

This is the COMPLETE equipment list. Every `equipment` id you reference in
the sidecar (see below) must be one of these ids, exactly. `requires` means
the item needs another id to function (e.g. the landmine needs the
barbell); `requiresRack` means it occupies the rack while in use;
`singleUser` means only one athlete can be on it at a time, however many
exist.

```json
{{EQUIPMENT}}
```

## Who you're programming for

{{ATHLETE_CONTEXT}}

## Programming principles

{{PROGRAMMING_PRINCIPLES}}

## Exercises used in the last few weeks — do not repeat these

```json
{{RECENT_EXERCISES}}
```

## Output contract — read this exactly, it is validated mechanically

You must write **two files**, and nothing else:

### 1. `sessions/malvern-fc/{{DATE}}.json` — the published session

This is the ONLY thing an athlete ever sees. Respond with exactly this
shape — no markdown fences, no extra fields, no further nesting:

```json
{
  "weekLabel": "Week of <date>",
  "notes": "Optional line shown above the session — meeting point, what to bring, focus for the week.",
  "sections": [
    {
      "name": "Warm-up",
      "exercises": [
        { "name": "Jog + dynamic stretch", "sets": "1", "reps": "5 min", "notes": "" }
      ]
    }
  ]
}
```

Rules, enforced mechanically after you finish (not advisory):
- `weekLabel` and `notes` are each optional (`null` if not needed) — max 80 and 2000 characters.
- Up to 12 `sections`, each with a `name` (max 60 characters) and up to 20 `exercises`.
- Every exercise needs a `name` (max 100 characters). `sets`/`reps`/`notes` are free text, not parsed numbers — max 20/40/300 characters, `""` if not applicable. Write them the way a person reads them ("3", "AMRAP", "30s"), not the way a tracked program would store them.
- This app keeps no history and tracks no per-athlete progress against this session — don't write as if it will recall "last week's weight"; restate anything that still matters.
- Fit the whole session (warm-up through cool-down) within the session parameters' duration window above.
- Do not use any exercise name from the "do not repeat" list above.

### 2. `sessions/malvern-fc/{{DATE}}.stations.json` — the station-rotation sidecar

**Never published — repo-only, exists purely so the equipment-clash
checker can verify your station assignments are physically possible.**
Every exercise in the session JSON must have a matching entry here, in the
SAME section, and every entry here must match an exercise in the session
JSON — no exercise exists in only one of the two files.

```json
{
  "blocks": [
    {
      "section": "<exactly matches a section name in the session JSON>",
      "slots": [
        {
          "slot": 1,
          "assignments": [
            { "athlete": "A", "exercise": "<exactly matches an exercise name in that section>", "equipment": ["<equipment id>"] }
          ]
        }
      ]
    }
  ]
}
```

- `athlete` is any stable label ("A", "B", "C" — one per athlete, consistent across slots in the same block).
- `equipment` lists the equipment id(s) that specific assignment uses directly — list the item itself (e.g. `"jhooks"`), not every id it implies through `requires`; the checker expands that for you.
- No two assignments in the same slot may use equipment that conflicts — a `singleUser` item can't be assigned to two athletes in the same slot, and nothing can be used more times than its `quantity`. Remember that `requiresRack` items all compete for the one rack, and that `requires` chains (the landmine needs the barbell; j-hooks need the barbell too) count as using every id in the chain, not just the one you named.

## Before you finish

Run, in order, fixing your output until all three pass:

```
npx tsx scripts/malvern-fc/validate-session.ts sessions/malvern-fc/{{DATE}}.json
npx tsx scripts/malvern-fc/validate-stations.ts sessions/malvern-fc/{{DATE}}.json sessions/malvern-fc/{{DATE}}.stations.json
npx tsx scripts/malvern-fc/check-repeats.ts sessions/malvern-fc/{{DATE}}.json
```

These are the same three checks that run independently after you're done —
passing them yourself first just means fewer round trips, not a skipped
step. Do not commit, push, or open a pull request — that happens
separately, after your output is re-validated one more time.
