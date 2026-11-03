import { describe, expect, it } from "vitest";
import { assertSessionOwner } from "@/lib/api-session";

const OWNER = "user_owner";
const OTHER = "user_other";

/** A minimal stand-in for the chainable Supabase client `assertSessionOwner` reads through. */
function fakeDb(row: unknown) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: row }) }),
      }),
    }),
  };
}

describe("assertSessionOwner", () => {
  it("allows a freestyle session's own owner", async () => {
    const db = fakeDb({ userId: OWNER, program: null });
    expect((await assertSessionOwner(db, "s1", OWNER)).ok).toBe(true);
  });

  it("allows a program session's own owner", async () => {
    const db = fakeDb({ userId: null, program: { userId: OWNER, isShared: false } });
    expect((await assertSessionOwner(db, "s1", OWNER)).ok).toBe(true);
  });

  it("refuses a non-owner on an ordinary program session", async () => {
    const db = fakeDb({ userId: null, program: { userId: OWNER, isShared: false } });
    const result = await assertSessionOwner(db, "s1", OTHER);
    expect(result.ok).toBe(false);
  });

  it("refuses a non-owner on an ordinary freestyle session", async () => {
    const db = fakeDb({ userId: OWNER, program: null });
    expect((await assertSessionOwner(db, "s1", OTHER)).ok).toBe(false);
  });

  it("allows ANY signed-in athlete on a shared program's session", async () => {
    const db = fakeDb({ userId: null, program: { userId: OWNER, isShared: true } });
    expect((await assertSessionOwner(db, "s1", OTHER)).ok).toBe(true);
    expect((await assertSessionOwner(db, "s1", OWNER)).ok).toBe(true);
  });

  it("refuses with 404 when the session doesn't exist", async () => {
    const db = fakeDb(null);
    const result = await assertSessionOwner(db, "s1", OWNER);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(404);
  });
});
