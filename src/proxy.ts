import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";

// Pages anyone can reach without being signed in.
const isPublicRoute = createRouteMatcher([
  "/login(.*)",
  "/admin/sign-in(.*)",
  // Exercise overhaul Step 3 (docs/exercise-overhaul.md) dev-only preview
  // pages — no user data, 404s outside development (see each page), and
  // needs no Clerk session to view.
  "/dev(.*)",
]);

// API routes enforce auth in their own handlers (returning JSON 401 via
// auth()), so the middleware must never redirect them to a sign-in page.
const isApiRoute = createRouteMatcher(["/api(.*)"]);

// Admin pages send unauthenticated users to the admin sign-in rather than the
// regular /login screen.
const isAdminPage = createRouteMatcher(["/admin(.*)"]);

/**
 * Clerk is the identity provider for the whole app. Regular users sign in at
 * /login; admins at /admin/sign-in. Supabase is used only as the data layer
 * (via the service-role client, scoped by the Clerk user id in each route).
 */
const clerkProxy = clerkMiddleware(
  async (auth, request) => {
    if (isApiRoute(request) || isPublicRoute(request)) {
      return NextResponse.next();
    }
    if (isAdminPage(request)) {
      await auth.protect({
        unauthenticatedUrl: new URL("/admin/sign-in", request.url).toString(),
      });
      return NextResponse.next();
    }
    await auth.protect();
    return NextResponse.next();
  },
  { signInUrl: "/login" }
);

export function proxy(request: NextRequest, event: NextFetchEvent) {
  return clerkProxy(request, event);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
