import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_ROUTES = ["/login", "/register", "/auth/callback"];

const isAdminPage = createRouteMatcher(["/admin(.*)"]);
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
 * Admin is authenticated with Clerk; everything else stays on Supabase.
 * Clerk middleware runs so that `auth()`/`currentUser()` work in the admin
 * pages and API routes downstream.
 */
const clerkProxy = clerkMiddleware(async (auth, request) => {
  // Admin API routes enforce the allowlist themselves (and need JSON errors,
  // not a sign-in redirect), so just let Clerk context attach and pass through.
  if (isAdminApi(request)) {
    return NextResponse.next();
  }

  // Admin pages require a signed-in Clerk user (the sign-in page is public).
  if (isAdminPage(request)) {
    if (!isAdminSignIn(request)) {
      await auth.protect();
    }
    return NextResponse.next();
  }

  // Non-admin routes: regular Supabase session handling.
  return supabaseProxy(request);
}, { signInUrl: "/admin/sign-in" });

// If Clerk isn't configured yet, fall back to Supabase-only so the rest of the
// app keeps working (admin routes will just redirect to the Supabase /login).
export const proxy = process.env.CLERK_SECRET_KEY ? clerkProxy : supabaseProxy;

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
