# Animation art sources

Exercise overhaul Step 3 (docs/exercise-overhaul.md). Both repos are cloned
into `data/animation-sources/` (gitignored — see Step 3 Part A item 1) for
inspection and, in Part B, as the source for copying individual art files
into `public/exercise-art/`. The clones themselves are never committed.

| Repo | Local path | Commit | Cloned |
|---|---|---|---|
| github.com/bryllim/workout-guide | `data/animation-sources/workout-guide` | `aac599224bb9780305239607ef98540b7e0ce389` (2026-08-27) | 2026-12-22 |
| github.com/everkinetic/data | `data/animation-sources/everkinetic-data` | `446bb9a3d0c3beb6b84f7c9d77dfc8af707a2ab6` (2022-02-20) | 2026-12-22 |

To re-fetch at these exact commits:

```bash
git clone https://github.com/bryllim/workout-guide.git data/animation-sources/workout-guide
git -C data/animation-sources/workout-guide checkout aac599224bb9780305239607ef98540b7e0ce389

git clone https://github.com/everkinetic/data.git data/animation-sources/everkinetic-data
git -C data/animation-sources/everkinetic-data checkout 446bb9a3d0c3beb6b84f7c9d77dfc8af707a2ab6
```
