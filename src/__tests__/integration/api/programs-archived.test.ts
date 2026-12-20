// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, TEST_USER_ID, type DbMock } from "./harness";

/**
 * GET /api/programs/archived.
 *
 * This used to select("*, sessions:Session(*, exercises:Exercise(*))") — every
 * column of every exercise of every session of every archived program — when
 * the list only ever renders a name, goal, completion date and a count (see
 * archived/page.tsx). The one thing worth pinning here is that the fix
 * actually named the columns rather than quietly drifting back to `*`.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { GET } = await import("@/app/api/programs/archived/route");

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock({ Program: { data: [] } });
});

describe("GET /api/programs/archived", () => {
  it("does not select every column", async () => {
    await GET(new Request("https://ironlog.test/api/programs/archived"), undefined);
    const select = db
      .queriesFor("Program")
      .flatMap((q) => q.ops)
      .find((op) => op.method === "select");
    expect(select?.args[0]).not.toContain("*");
  });

  it("scopes to the signed-in athlete's archived programs", async () => {
    await GET(new Request("https://ironlog.test/api/programs/archived"), undefined);
    expect(db.scopedBy("Program", "userId", TEST_USER_ID)).toBe(true);
    expect(db.scopedBy("Program", "isArchived", true)).toBe(true);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    const res = await GET(new Request("https://ironlog.test/api/programs/archived"), undefined);
    expect(res.status).toBe(401);
  });
});
