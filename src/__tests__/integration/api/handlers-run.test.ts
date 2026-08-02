// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createDbMock, jsonRequest, TEST_USER_ID } from "./harness";

/**
 * Every route runs its handler body when signed in.
 *
 * The auth suite proves handlers refuse an unauthenticated request. That is a
 * property of the wrapper, and it holds without the body ever executing — so on
 * its own it would pass even if every handler beneath it were broken.
 *
 * This is the other half: call each handler as a signed-in athlete and require
 * it to answer something deliberate. A 500 means it threw, which is exactly how
 * the authedRoute conversion would fail — a handler reaching for `params.id`
 * that no longer arrives, an un-awaited promise, a renamed context field. Those
 * are invisible to the type checker once a handler takes a destructured object.
 *
 * Bodies here are empty, so a 4xx is a perfectly good answer — the assertion is
 * "decided", not "succeeded".
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
  currentUser: () =>
    Promise.resolve({
      id: currentUserId,
      primaryEmailAddress: { emailAddress: "admin@ironlog.test" },
      emailAddresses: [{ emailAddress: "admin@ironlog.test" }],
    }),
  clerkClient: () =>
    Promise.resolve({
      users: {
        getUserList: vi.fn().mockResolvedValue({ data: [] }),
        deleteUser: vi.fn().mockResolvedValue({}),
      },
    }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

// The generation route calls Anthropic. Stubbed so this suite exercises our
// handler rather than the network — and never spends anything.
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: vi.fn().mockResolvedValue({ content: [{ type: "text", text: "{}" }] }) };
  },
}));

// The admin wrapper checks this allowlist, and reads it at call time.
process.env.ADMIN_EMAILS = "admin@ironlog.test";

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

const ROUTES = findRoutes().map((abs) => ({
  name: relative(API_ROOT, abs).split(sep).slice(0, -1).join("/") || "(root)",
  abs,
}));

const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"] as const;

const CONTEXT = {
  params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000", name: "Back Squat" }),
};

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock();
});

describe.each(ROUTES)("/api/$name", ({ abs, name }) => {
  it("runs its handler and answers deliberately when signed in", async () => {
    const mod = (await import(abs)) as Record<string, unknown>;
    const handlers = METHODS.filter((m) => typeof mod[m] === "function");

    for (const method of handlers) {
      db = createDbMock();
      const handler = mod[method] as (r: Request, c: unknown) => Promise<Response>;

      // A URL with the query string the DELETE handlers read, so they get past
      // their own validation and into the body of the handler.
      const res = await handler(
        jsonRequest(method === "GET" ? undefined : {}, {
          method,
          url: "https://ironlog.test/api/route?exerciseId=00000000-0000-4000-8000-000000000000",
        }),
        CONTEXT,
      );

      expect(
        res.status,
        `${method} /api/${name} threw instead of answering — the handler body failed to run`,
      ).not.toBe(500);
      expect(res.status, `${method} /api/${name} rejected a signed-in athlete`).not.toBe(401);
    }
  });
});
