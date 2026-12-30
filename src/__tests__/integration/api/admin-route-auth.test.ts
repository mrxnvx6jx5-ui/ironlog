// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createDbMock, jsonRequest } from "./harness";

/**
 * docs/admin-ui.md: "Keep `adminRoute` on every admin API route. Test that
 * signed-out users get 401 and non-admins get 403." Discovers routes from the
 * filesystem (the same approach as auth-enforcement.test.ts / handlers-run.test.ts)
 * so a new admin route is covered the moment it exists, scoped to
 * src/app/api/admin rather than the whole API.
 */

let currentUserId: string | null = "user_signed_in";
let currentEmail: string | null = "stranger@example.com";
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
  currentUser: () =>
    Promise.resolve(
      currentUserId
        ? { primaryEmailAddress: { emailAddress: currentEmail }, emailAddresses: [{ emailAddress: currentEmail }] }
        : null,
    ),
  clerkClient: () =>
    Promise.resolve({
      users: {
        getUser: vi.fn().mockResolvedValue({ primaryEmailAddress: { emailAddress: currentEmail } }),
        getUserList: vi.fn().mockResolvedValue({ data: [] }),
        deleteUser: vi.fn().mockResolvedValue({}),
      },
    }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

// The admin wrapper reads this allowlist at call time; "stranger@example.com"
// (the default signed-in identity above) is deliberately not on it.
process.env.ADMIN_EMAILS = "admin@ironlog.test";

const ADMIN_ROOT = join(process.cwd(), "src/app/api/admin");

function findRoutes(dir = ADMIN_ROOT): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...findRoutes(full));
    else if (entry === "route.ts") out.push(full);
  }
  return out;
}

const ROUTES = findRoutes().map((abs) => ({
  name: relative(ADMIN_ROOT, abs).split(sep).slice(0, -1).join("/") || "(root)",
  abs,
}));

const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"] as const;

/** Dynamic segments are irrelevant here — the admin check runs before params
 *  are even read. */
const CONTEXT = { params: Promise.resolve({ userId: "u_other" }) };

beforeEach(() => {
  currentUserId = "user_signed_in";
  currentEmail = "stranger@example.com";
  db = createDbMock();
});

describe("admin route discovery", () => {
  it("finds the admin routes (guards against this suite silently testing nothing)", () => {
    expect(ROUTES.length).toBeGreaterThan(5);
  });
});

describe.each(ROUTES)("/api/admin/$name", ({ abs, name }) => {
  it("is 401 when signed out, 403 for a signed-in non-admin, and never touches the database either way", async () => {
    const mod = (await import(abs)) as Record<string, unknown>;
    const handlers = METHODS.filter((m) => typeof mod[m] === "function");
    expect(handlers.length, `no HTTP handlers exported from admin/${name}`).toBeGreaterThan(0);

    for (const method of handlers) {
      const handler = mod[method] as (r: Request, c: unknown) => Promise<Response>;
      const body = method === "GET" || method === "DELETE" ? undefined : {};

      currentUserId = null;
      db = createDbMock();
      const signedOut = await handler(jsonRequest(body, { method }), CONTEXT);
      expect(signedOut.status, `${method} /api/admin/${name} should be 401 when signed out`).toBe(401);
      expect(db.queries, `${method} /api/admin/${name} queried the database while signed out`).toEqual([]);

      currentUserId = "user_signed_in";
      currentEmail = "stranger@example.com";
      db = createDbMock();
      const nonAdmin = await handler(jsonRequest(body, { method }), CONTEXT);
      expect(nonAdmin.status, `${method} /api/admin/${name} should be 403 for a signed-in non-admin`).toBe(403);
      expect(db.queries, `${method} /api/admin/${name} queried the database for a non-admin`).toEqual([]);
    }
  });
});
