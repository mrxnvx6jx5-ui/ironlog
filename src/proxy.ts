import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { createServerClient } from "@supabase/ssr";
import {
  NextResponse,
  type NextRequest,
  type NextFetchEvent,
} from "next/server";

const PUBLIC_ROUTES = ["/login", "/register", "/auth/callback"];

const isAdminRoute = createRouteMatcher(["/admin(.*)", "/api/admin(.*)"]);
const isAdminApi = createRouteMatcher(["/api/admin(.*)"]);
const isAdminSignIn = createRouteMatcher(["/admin/sign-in(.*)"]);

/**
 * Regular app users are authenticated with Supabase. This refreshes their
 * session and gates non-public routes behind a Supabase login.
 */
async function supabaseProxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicRoute = PUBLIC_ROUTES.some((route) =>
    request.nextUrl.pathname.startsWith(route)
  );

  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

/**
 * Clerk protects the admin area only. Kept as its own middleware so Clerk's
 * processing (including the dev-instance handshake) NEVER runs on the
 * Supabase-authenticated app — otherwise it intercepts routes like
 * /auth/callback and breaks the Supabase OAuth flow.
 */
const clerkAdminProxy = clerkMiddleware(
  async (auth, request) => {
    // Admin API enforces the allowlist itself (and needs JSON errors, not a
    // sign-in redirect); just attach Clerk context and pass through.
    if (isAdminApi(request)) {
      return NextResponse.next();
    }
    // Admin pages require a signed-in Clerk user (the sign-in page is public).
    if (!isAdminSignIn(request)) {
      await auth.protect();
    }
    return NextResponse.next();
  },
  { signInUrl: "/admin/sign-in" }
);

export function proxy(request: NextRequest, event: NextFetchEvent) {
  // Only the admin area runs through Clerk; everything else is Supabase-only.
  // If Clerk isn't configured yet, admin falls back to the Supabase /login.
  if (process.env.CLERK_SECRET_KEY && isAdminRoute(request)) {
    return clerkAdminProxy(request, event);
  }
  return supabaseProxy(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
