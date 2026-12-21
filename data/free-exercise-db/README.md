# free-exercise-db

Third-party reference dataset used by `scripts/match-exercises.ts` and (Step
1 Part B) `scripts/rewrite-descriptions.ts` for the exercise-overhaul.

- **Source**: https://github.com/yuhonas/free-exercise-db
- **File fetched**: `dist/exercises.json` from the `main` branch
- **Fetched**: 2026-12-21
- **License**: Unlicense (public domain) — see
  https://github.com/yuhonas/free-exercise-db/blob/main/LICENSE
- **Shape**: a JSON array of 897 exercises, each with `name`, `force`,
  `level`, `mechanic`, `equipment`, `primaryMuscles`, `secondaryMuscles`,
  `instructions` (array of strings), `category`, `images`, `id`.

## Why it's gitignored

`exercises.json` is ~1.0MB — not this project's own data, and trivially
re-fetchable, so it isn't committed (see `.gitignore`). To get it again:

```bash
mkdir -p data/free-exercise-db
curl -sL -o data/free-exercise-db/exercises.json \
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json"
```

Note the upstream repo has moved past this exact snapshot since 2026-12-21 —
re-fetching later may return a dataset with more or renamed entries than
what `docs/exercise-matches.csv` was matched against. If that matters,
pin a specific commit instead of `main` in the URL above.
