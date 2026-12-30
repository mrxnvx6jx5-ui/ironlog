// docs/admin-ui.md finding #1 ("close to breaking"): Postgres/PostgREST
// returns at most 1,000 rows from a single `.select()`, and the migrations
// imply the library is around 1,680 rows. A single-request read silently
// drops whatever falls after row 1,000 — no error, no warning, exercises
// late in the alphabet just aren't there. This is the one shared reader for
// "every row of the library", used by the admin library API, /api/library and
// /api/ai so the rule is never implemented twice.

const PAGE_SIZE = 1000;
export const LIBRARY_PAGE_SIZE = PAGE_SIZE;

export type PagedResult<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Fetch every row of a query, one 1,000-row page at a time, ordered by the
 * caller (name, then id — see docs/admin-ui.md). `fetchPage(from, to)` should
 * apply `.range(from, to)` to the same filtered/ordered query on each call;
 * the next page is only requested when the last one came back full — proof
 * there might be more — so a result that fits in one page (every athlete
 * request today) costs exactly the one round trip it always did.
 *
 * A failure on any page is NOT papered over with whatever was already
 * fetched: returning a partial list silently would be worse than the
 * 1,000-row bug this replaces. The whole call fails and the caller decides
 * what to do, same as any other database error here.
 */
export async function readAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedResult<T>>,
): Promise<PagedResult<T>> {
  const all: T[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = data ?? [];
    all.push(...page);
    if (page.length < PAGE_SIZE) return { data: all, error: null };
    from += PAGE_SIZE;
  }
}
