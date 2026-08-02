// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createDbMock, jsonRequest, TEST_USER_ID } from "./harness";

/**
 * The invariant that protects every route: an unauthenticated request must be
 * refused, and the handler body must not run.
 *
 * This discovers routes from the filesystem rather than listing them, so a new
 * route is covered the moment it exists — the failure mode this guards against
 * is someone adding a handler and forgetting the auth call, which a hand-kept
 * list would silently miss.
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

/** Every route.ts under src/app/api, as an import specifier. */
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
  /** e.g. "history/import" */
  name: relative(API_ROOT, abs).split(sep).slice(0, -1).join("/") || "(root)",
  abs,
}));

const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"] as const;

/** Dynamic segments are irrelevant here — every handler gets a plausible id. */
const CONTEXT = { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000", name: "Back Squat" }) };

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock();
});

describe("API route discovery", () => {
  it("finds the routes (guards against this suite silently testing nothing)", () => {
    expect(ROUTES.length).toBeGreaterThan(15);
  });
});

describe.each(ROUTES)("/api/$name", ({ abs, name }) => {
  it("refuses every exported method when signed out, without touching the database", async () => {
    const mod = (await import(abs)) as Record<string, unknown>;
    const handlers = METHODS.filter((m) => typeof mod[m] === "function");

    expect(handlers.length, `no HTTP handlers exported from ${name}`).toBeGreaterThan(0);

    for (const method of handlers) {
      currentUserId = null;
      db = createDbMock();

      const handler = mod[method] as (r: Request, c: unknown) => Promise<Response>;
      const res = await handler(
        jsonRequest(method === "GET" || method === "DELETE" ? undefined : {}, { method }),
        CONTEXT,
      );

      expect(res.status, `${method} /api/${name} should be 401 when signed out`).toBe(401);
      // A route that queried before checking auth would leak across users even
      // though it returned 401 — the status alone isn't enough.
      expect(db.queries, `${method} /api/${name} queried the database while signed out`).toEqual([]);
    }
  });
});
