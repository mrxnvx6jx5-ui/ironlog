// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createDbMock, jsonRequest, TEST_USER_ID } from "./harness";

/**
 * The service-role client bypasses Row Level Security, so nothing in the
 * database stops one athlete reading another's rows. The only thing that does
 * is every query carrying `.eq("userId", …)`, by hand, in every route.
 *
 * That is exactly the kind of rule people forget. This asserts it for the
 * read handlers, which need no request body and so reach their queries with a
 * generic call. Write handlers are covered individually, where a valid body
 * can be supplied.
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const API_ROOT = join(process.cwd(), "src/app/api");

function findRoutes(dir = API_ROOT): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...findRoutes(full));
    else if (entry === "route.ts") out.push(full);
  }
  return out;
}

/**
 * Tables that are deliberately not user-scoped.
 * LibraryExercise is the shared closed vocabulary every athlete selects from.
 * MalvernFcSession is the one shared, read-only session every signed-in
 * athlete sees the same copy of — no userId column exists on it at all (see
 * src/lib/malvern-fc.ts).
 */
const SHARED_TABLES = new Set(["LibraryExercise", "MalvernFcSession"]);

/**
 * Admin routes read across all users by design — that is their purpose, and
 * they are gated separately by the ADMIN_EMAILS allowlist rather than by
 * userId. Excluded here so the rule stays meaningful for athlete routes.
 */
const ADMIN_PREFIX = "admin";

/**
 * Routes that establish ownership after fetching rather than in the query, so
 * this suite can't see it. Each must name the test that does prove it —
 * an exemption without one is a hole, not an exception.
 */
const VERIFIED_ELSEWHERE: Record<string, string> = {
  "sessions/[id]":
    "Ownership is two-branched (Session.userId or Session.program.userId), which " +
    "PostgREST can't express as one filter, so it's checked after the fetch. " +
    "Proven by session-ownership.test.ts.",
  "sessions/[id]/suggestions":
    "Same two-branched session ownership, checked after the fetch by " +
    "assertSessionOwner — and nothing else is read until it passes. The " +
    "preferences it ranks with ARE scoped by userId. Both are proven by " +
    "session-suggestions.test.ts.",
  "sessions/[id]/progress":
    "Same two-branched session ownership, checked after the fetch by " +
    "assertSessionOwner. The draft read itself IS scoped by userId — that, and " +
    "the refusal of another athlete's session, are proven by " +
    "session-progress.test.ts.",
};

const READ_ROUTES = findRoutes()
  .map((abs) => ({ name: relative(API_ROOT, abs).split(sep).slice(0, -1).join("/"), abs }))
  .filter((r) => !r.name.startsWith(ADMIN_PREFIX));

const CONTEXT = { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000", name: "Back Squat" }) };

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock();
});

describe.each(READ_ROUTES)("/api/$name", ({ abs, name }) => {
  it("scopes every user-owned table it reads to the signed-in user", async () => {
    const mod = (await import(abs)) as Record<string, unknown>;
    const get = mod.GET as ((r: Request, c: unknown) => Promise<Response>) | undefined;
    if (typeof get !== "function") return; // covered by its own write test
    if (VERIFIED_ELSEWHERE[name]) return;

    db = createDbMock();
    await get(jsonRequest(undefined, { method: "GET" }), CONTEXT);

    const unscoped = db.queries.filter((q) => {
      if (SHARED_TABLES.has(q.table)) return false;
      return !q.ops.some(
        (op) =>
          op.method === "eq" &&
          typeof op.args[0] === "string" &&
          // Either the table's own column, or a joined one — SetLog has no
          // userId of its own and is scoped through `workoutLog.userId`.
          (op.args[0] === "userId" || op.args[0].endsWith(".userId")) &&
          op.args[1] === TEST_USER_ID,
      );
    });

    expect(
      unscoped.map((q) => q.table),
      `GET /api/${name} queried ${unscoped.map((q) => q.table).join(", ")} without scoping to userId`,
    ).toEqual([]);
  });
});

describe("the scoping rule itself", () => {
  it("fails a query that omits the userId filter", () => {
    const mock = createDbMock();
    const client = mock.client as { from: (t: string) => Record<string, (...a: unknown[]) => unknown> };
    client.from("WorkoutLog").select("*");
    expect(mock.scopedBy("WorkoutLog", "userId", TEST_USER_ID)).toBe(false);
  });

  it("passes a query that includes it", () => {
    const mock = createDbMock();
    const client = mock.client as { from: (t: string) => Record<string, (...a: unknown[]) => unknown> };
    const q = client.from("WorkoutLog").select("*") as Record<string, (...a: unknown[]) => unknown>;
    q.eq("userId", TEST_USER_ID);
    expect(mock.scopedBy("WorkoutLog", "userId", TEST_USER_ID)).toBe(true);
  });
});

describe("exemptions", () => {
  it("only exempts routes that still exist", () => {
    const names = new Set(READ_ROUTES.map((r) => r.name));
    for (const name of Object.keys(VERIFIED_ELSEWHERE)) {
      expect(names.has(name), `exemption for a route that no longer exists: ${name}`).toBe(true);
    }
  });

  it("gives a reason for each, naming where the property is proven", () => {
    for (const [name, reason] of Object.entries(VERIFIED_ELSEWHERE)) {
      expect(reason, `${name} needs a reason`).toMatch(/\.test\.ts/);
    }
  });
});
