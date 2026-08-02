import { vi } from "vitest";

/**
 * Test harness for the API routes.
 *
 * Route handlers are plain exported functions, so they can be called directly
 * with a Request — no server needed. Clerk and the Supabase admin client are
 * mocked at the module boundary, which means `authed()` itself still runs and
 * its real 401 is what gets asserted.
 *
 * The database mock records every call in the chain. That matters more than
 * returning realistic rows: the service-role client bypasses RLS, so the
 * security property these routes depend on is that every query is scoped by
 * `userId`. `queriesFor()` lets a test prove it rather than assume it.
 */

/** One `.from(table)` chain and the calls made on it, in order. */
export type RecordedQuery = {
  table: string;
  ops: Array<{ method: string; args: unknown[] }>;
};

export type TableResult = { data?: unknown; error?: { message: string } | null; count?: number };

export type DbMock = {
  /** Every chain issued, in order. */
  queries: RecordedQuery[];
  /** Chains against one table. */
  queriesFor: (table: string) => RecordedQuery[];
  /** True if any chain on `table` filtered by that column/value. */
  scopedBy: (table: string, column: string, value: unknown) => boolean;
  client: unknown;
};

/**
 * Build a chainable Supabase mock.
 *
 * `results` maps a table name to what its chain should resolve to. A Proxy
 * handles the chain generically, so routes can call any builder method
 * (`select`, `eq`, `order`, `limit`, `in`, `gte`, `single`, …) without the
 * mock needing to know about it in advance.
 */
export function createDbMock(results: Record<string, TableResult> = {}): DbMock {
  const queries: RecordedQuery[] = [];

  function builderFor(query: RecordedQuery): unknown {
    const resolve = () => {
      const r = results[query.table] ?? {};
      return { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null };
    };

    const target = function () {} as unknown as object;
    const proxy: unknown = new Proxy(target, {
      get(_t, prop) {
        // Awaiting anywhere in the chain resolves to the configured result,
        // matching Supabase's thenable builder.
        if (prop === "then") {
          return (onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
            Promise.resolve(resolve()).then(onFulfilled, onRejected);
        }
        if (prop === "catch" || prop === "finally") {
          return (fn: (v: unknown) => unknown) =>
            (Promise.resolve(resolve()) as unknown as Record<string, (f: unknown) => unknown>)[
              String(prop)
            ](fn);
        }
        return (...args: unknown[]) => {
          query.ops.push({ method: String(prop), args });
          return proxy;
        };
      },
    });
    return proxy;
  }

  const client = {
    from(table: string) {
      const query: RecordedQuery = { table, ops: [] };
      queries.push(query);
      return builderFor(query);
    },
    auth: {
      admin: {
        deleteUser: vi.fn().mockResolvedValue({ data: null, error: null }),
        listUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }),
      },
    },
  };

  return {
    queries,
    queriesFor: (table) => queries.filter((q) => q.table === table),
    scopedBy: (table, column, value) =>
      queries
        .filter((q) => q.table === table)
        .some((q) =>
          q.ops.some(
            (op) =>
              (op.method === "eq" || op.method === "match") &&
              (op.args[0] === column || (op.args[0] as Record<string, unknown>)?.[column] !== undefined) &&
              (op.args[1] === value || (op.args[0] as Record<string, unknown>)?.[column] === value),
          ),
        ),
    client,
  };
}

/** The signed-in user every test uses unless it needs another. */
export const TEST_USER_ID = "user_test_123";

/** Build a JSON request. Pass `undefined` for no body, a string for a malformed one. */
export function jsonRequest(
  body?: unknown,
  init: { method?: string; url?: string } = {},
): Request {
  const { method = "POST", url = "https://ironlog.test/api/route" } = init;
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Read a handler's JSON body without caring whether it parses. */
export async function readJson(res: Response): Promise<unknown> {
  return res.json().catch(() => null);
}
