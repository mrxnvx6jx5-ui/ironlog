// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The two facts about where things run that the code cannot state for itself.
 *
 * Both were, at one point, the difference between a screen appearing and a
 * screen appearing eventually — and neither is reachable from any other test,
 * because one lives in a deployment config and the other in a schema.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const FK_MIGRATION = "prisma/migrations/add_foreign_key_indexes.sql";

describe("function region", () => {
  /**
   * Functions ran in Vercel's default region (Washington) while the database
   * sits in Singapore, so a request went Sydney -> Washington -> Singapore and
   * back. Measured: a Clerk 401 that never reached the database took 402ms;
   * pinning the region brought the same request to 162ms.
   *
   * Deleting vercel.json silently restores the default, which is why this is
   * asserted rather than assumed. Changing the region is a legitimate decision
   * — see the trade-off in lib/supabase/admin.ts — but it should be made on
   * purpose, and this test is where you record having made it.
   */
  const config = JSON.parse(read("vercel.json")) as { regions?: string[] };

  it("is pinned, not left to the platform default", () => {
    expect(config.regions).toBeDefined();
    expect(config.regions).toHaveLength(1);
  });

  it("is syd1 — beside the athlete, one hop from the database", () => {
    expect(config.regions?.[0]).toBe("syd1");
  });
});

describe("indexed foreign keys", () => {
  /**
   * Postgres indexes a primary key and a unique constraint for you. It does not
   * index a foreign key — so every join in this app ran as a sequential scan
   * until these were added. SetLog is the one that will hurt: it gains a row for
   * every set of every session, forever, and is read by join from both sides.
   *
   * Mirrored in prisma/migrations/add_foreign_key_indexes.sql. A model added
   * later with a foreign key nothing indexes is exactly the regression this is
   * here to catch.
   */
  const schema = read("prisma/schema.prisma");

  /** The body of one `model X { ... }` block. */
  function model(name: string): string {
    const start = schema.indexOf(`model ${name} {`);
    expect(start, `model ${name} not found`).toBeGreaterThan(-1);
    return schema.slice(start, schema.indexOf("\n}", start));
  }

  /** Index, model, and the migration that put it in the database. */
  const expected: Array<{ model: string; index: string; migration: string }> = [
    { model: "Program", index: "@@index([userId])", migration: FK_MIGRATION },
    { model: "Session", index: "@@index([programId])", migration: FK_MIGRATION },
    { model: "Exercise", index: "@@index([sessionId])", migration: FK_MIGRATION },
    { model: "WorkoutLog", index: "@@index([userId, date])", migration: FK_MIGRATION },
    { model: "WorkoutLog", index: "@@index([sessionId])", migration: FK_MIGRATION },
    { model: "SetLog", index: "@@index([workoutLogId])", migration: FK_MIGRATION },
    { model: "SetLog", index: "@@index([exerciseId])", migration: FK_MIGRATION },
    { model: "TrainingFeedback", index: "@@index([userId])", migration: FK_MIGRATION },
    { model: "TrainingFeedback", index: "@@index([workoutLogId])", migration: FK_MIGRATION },
    { model: "GenerationLog", index: "@@index([userId])", migration: FK_MIGRATION },
    // Older than the sweep above, and already in the database.
    { model: "ScheduledSession", index: "@@index([userId, date])", migration: "" },
  ];

  for (const { model: name, index } of expected) {
    it(`${name} declares ${index}`, () => {
      expect(model(name)).toContain(index);
    });
  }

  it("creates in SQL every index the sweep declared", () => {
    // The schema alone changes nothing: migrations here are hand-written SQL run
    // with `prisma db execute`, so an @@index with no matching CREATE INDEX is a
    // declaration the database has never seen.
    const sql = read(FK_MIGRATION);
    for (const { model: name, migration } of expected) {
      if (!migration) continue;
      expect(sql, `${name} is declared but never created`).toContain(`ON public."${name}"`);
    }
  });
});
