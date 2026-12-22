# free-exercise-db

Third-party reference dataset used by `scripts/match-exercises.ts` (Step 1
Part A) and, later, `scripts/rewrite-descriptions.ts` (Step 2) for the
exercise-overhaul. This is **the source of truth** for the library per
docs/exercise-overhaul.md's "The approach" section.

- **Source**: https://github.com/yuhonas/free-exercise-db
- **File fetched**: `dist/exercises.json`
- **Commit**: `a304abf2afcf2d2e89db658431f2a1ae52b5ebf1` (pinned, not `main` —
  see below)
- **Fetched**: 2026-12-21
- **License**: Unlicense (public domain) — see
  https://github.com/yuhonas/free-exercise-db/blob/main/LICENSE
- **Shape**: a JSON array of 897 exercises, each with `name`, `force`,
  `level`, `mechanic`, `equipment`, `primaryMuscles`, `secondaryMuscles`,
  `instructions` (array of strings), `category`, `images`, `id`.
- **Category counts** (full dataset): strength 584, stretching 121,
  plyometrics 63, powerlifting 38, cardio 35, olympic weightlifting 35,
  strongman 21.

## Why it's gitignored

`exercises.json` is ~1.0MB — not this project's own data, and trivially
re-fetchable, so it isn't committed (see `.gitignore`). To get this exact
snapshot again:

```bash
mkdir -p data/free-exercise-db
curl -sL -o data/free-exercise-db/exercises.json \
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/a304abf2afcf2d2e89db658431f2a1ae52b5ebf1/dist/exercises.json"
```

Pinned to this commit rather than `main` on purpose: `docs/exercise-
matches.csv` was matched against this exact snapshot, and re-fetching from
`main` later could return a dataset with renamed or added entries that no
longer line up with it. To intentionally re-pin to a newer commit, update
both the hash above and the one in this file's curl command.
