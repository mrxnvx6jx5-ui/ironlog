import { describe, expect, it } from "vitest";
import { buildAthleteCoaching } from "@/lib/coaching/athlete-detail";

/**
 * docs/admin-ui.md Step 1: buildAthleteCoaching gains `resolved.trainingTypes`
 * (docs/program-creation.md's usual exercise types), read straight off the
 * already-`select("*")`-fetched UserPreferences row — no new query.
 */

function fakeDb(prefs: Record<string, unknown> | null, programs: unknown[] = []) {
  return {
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        order: () => chain,
        maybeSingle: () => Promise.resolve({ data: table === "UserPreferences" ? prefs : null }),
        then: (resolve: (v: { data: unknown }) => unknown) =>
          Promise.resolve({ data: table === "Program" ? programs : [] }).then(resolve),
      };
      return chain;
    },
  };
}

describe("buildAthleteCoaching — trainingTypes", () => {
  it("carries saved training type ids through unchanged", async () => {
    const result = await buildAthleteCoaching(fakeDb({ trainingTypes: ["weights", "yoga"] }), "u1", "a@x.com");
    expect(result.resolved.trainingTypes).toEqual(["weights", "yoga"]);
  });

  it("is null when nothing is saved, or when there's no preferences row at all", async () => {
    expect((await buildAthleteCoaching(fakeDb({ trainingTypes: null }), "u1", null)).resolved.trainingTypes).toBeNull();
    expect((await buildAthleteCoaching(fakeDb(null), "u1", null)).resolved.trainingTypes).toBeNull();
  });
});
