/**
 * UI refactor Step 0 (docs/ui-refactor.md): a fetch guard for the dev-only
 * preview pages under src/app/dev/.
 *
 * Those pages render the real Today and workout-log components against
 * invented data — never a signed-in session, never Supabase. Every call a
 * previewed page makes to one of OUR OWN `/api/*` routes — the only routes
 * that can reach Supabase — has to be answered by a fixture; anything
 * unmatched there REJECTS instead of falling through to the real route. A
 * missing stub should break the preview loudly, not quietly leak a request
 * out.
 *
 * Everything else — a different origin (Clerk's own frontend API), or a
 * same-origin request that isn't `/api/*` (Next's dev-mode error-overlay
 * symbolication calls, an RSC navigation payload) — is left to the real
 * `fetch`. Intercepting those too was tried and reverted: it floods the
 * console with noise from Next's own internal tooling, and — more
 * seriously — if the logger's `sessionId` param is ever missing, the real
 * page's own `router.push("/today")` fallback triggers a soft RSC-navigation
 * fetch; rejecting *that* makes Next fall back to a full hard navigation,
 * landing on the REAL `/today` route in a fresh page load where `fetch` is
 * no longer wrapped at all — exactly the Supabase leak this file exists to
 * prevent. Narrowing the guard to `/api/*` means that fallback still
 * soft-navigates fine, and if it ever did hit a real page, that page's own
 * `/api/*` calls would still be caught by this same guard, same-session.
 */

type Json = Record<string, unknown> | unknown[];

export type StubRoute = {
  test: (pathname: string, method: string) => boolean;
  respond: (full: string, init?: RequestInit) => Json | Response | Promise<Json | Response>;
};

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

// Captured once, before any wrapping — `installDevFetchStub` re-wraps
// `window.fetch` on every call (component re-render), so reading
// `window.fetch` at call time to find "the real fetch" would just capture
// last render's wrapper and chain forever.
let nativeFetch: typeof fetch | null = null;

/** Install the guard. Safe to call every render — it always re-wraps `fetch`
 *  with the latest fixture set rather than stacking wrappers. */
export function installDevFetchStub(routes: StubRoute[]): void {
  if (typeof window === "undefined") return;
  if (!nativeFetch) nativeFetch = window.fetch.bind(window);
  const real = nativeFetch;
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const full = requestUrl(input);
    let pathname: string | null = null;
    let sameOrigin = false;
    try {
      const u = new URL(full, window.location.origin);
      pathname = u.pathname;
      sameOrigin = u.origin === window.location.origin;
    } catch {
      // Not a parseable URL — pathname stays null, so it's treated as ours
      // (fails below) rather than silently passed through.
    }
    if (pathname !== null && (!sameOrigin || !pathname.startsWith("/api/"))) {
      return real(input, init); // Not one of ours — Clerk, Next internals, page navigation.
    }
    const method = (init?.method ?? "GET").toUpperCase();
    const route = routes.find((r) => r.test(pathname ?? full, method));
    if (!route) {
      console.error(`[dev-preview] no stub for ${method} ${full} — failing rather than reaching a real API route.`);
      return Promise.reject(new Error(`[dev-preview] no stub for ${method} ${full}`));
    }
    const result = await route.respond(full, init);
    if (result instanceof Response) return result;
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
}

export function jsonResponse(body: Json, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Match a literal pathname, GET by default. */
export function exact(pathname: string, respond: StubRoute["respond"], method = "GET"): StubRoute {
  return { test: (p, m) => p === pathname && m === method, respond };
}

/** Match a pathname prefix, any method — for endpoints the preview doesn't
 *  care to distinguish by verb (e.g. a DELETE nobody triggers in these states). */
export function prefix(start: string, respond: StubRoute["respond"]): StubRoute {
  return { test: (p) => p.startsWith(start), respond };
}
