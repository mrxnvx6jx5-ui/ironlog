// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, TEST_USER_ID, type DbMock } from "../integration/api/harness";

/**
 * The onboarding gate in front of every dashboard page.
 *
 * It used to be a Supabase round trip before every navigation — ~90ms in front
 * of every screen — to answer a question that changes once in an athlete's
 * life. The answer is now remembered, and that is worth a test in both
 * directions: it must stop asking once the answer is yes, and it must NOT stop
 * asking while the answer is no, or someone part-way through onboarding is
 * stranded there until the server instance recycles.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));
// The real one throws a framework-internal signal; this keeps the destination
// assertable without depending on how Next spells it.
class Redirected extends Error {
  constructor(readonly to: string) { super(`redirect:${to}`); }
}
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Redirected(to); },
}));

/**
 * A fresh module registry per test. The cache is module state, which is the
 * point of it — so a test that wants to observe a cold start has to get one.
 */
async function freshLayout() {
  vi.resetModules();
  const mod = await import("@/app/(dashboard)/layout");
  return mod.default as (props: { children: React.ReactNode }) => Promise<unknown>;
}

/** Render the layout, reporting a redirect as a value rather than a throw. */
async function render(layout: Awaited<ReturnType<typeof freshLayout>>): Promise<string | null> {
  try {
    await layout({ children: null });
    return null;
  } catch (e) {
    if (e instanceof Redirected) return e.to;
    throw e;
  }
}

const onboardedAthlete = { onboardingCompletedAt: "2026-01-01T00:00:00.000Z" };

beforeEach(() => {
  currentUserId = TEST_USER_ID;
});

describe("the onboarding gate", () => {
  it("asks the database once, then stops asking", async () => {
    db = createDbMock({ UserPreferences: { data: onboardedAthlete } });
    const layout = await freshLayout();

    expect(await render(layout)).toBeNull();
    expect(db.queriesFor("UserPreferences")).toHaveLength(1);

    // Four more screens, and not one of them waits on Singapore.
    for (let i = 0; i < 4; i++) expect(await render(layout)).toBeNull();
    expect(db.queriesFor("UserPreferences")).toHaveLength(1);
  });

  it("keeps asking while onboarding is unfinished", async () => {
    // Caching this answer would strand the athlete on the onboarding screen
    // until the server instance recycled.
    db = createDbMock({ UserPreferences: { data: { onboardingCompletedAt: null } } });
    const layout = await freshLayout();

    expect(await render(layout)).toBe("/onboarding");
    expect(await render(layout)).toBe("/onboarding");
    expect(db.queriesFor("UserPreferences")).toHaveLength(2);
  });

  it("lets someone through the moment they finish", async () => {
    db = createDbMock({ UserPreferences: { data: null } });
    const layout = await freshLayout();
    expect(await render(layout)).toBe("/onboarding");

    // They complete onboarding; the next navigation sees it.
    db = createDbMock({ UserPreferences: { data: onboardedAthlete } });
    expect(await render(layout)).toBeNull();
  });

  it("remembers per athlete, not globally", async () => {
    db = createDbMock({ UserPreferences: { data: onboardedAthlete } });
    const layout = await freshLayout();
    await render(layout);

    currentUserId = "user_someone_else";
    await render(layout);
    // The second athlete gets their own check rather than inheriting the first's.
    expect(db.queriesFor("UserPreferences")).toHaveLength(2);
  });

  it("sends a signed-out visitor to login without touching the database", async () => {
    db = createDbMock();
    const layout = await freshLayout();
    currentUserId = null;

    expect(await render(layout)).toBe("/login");
    expect(db.queries).toHaveLength(0);
  });
});
