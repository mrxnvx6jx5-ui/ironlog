"use client";

import { SignOutButton } from "@clerk/nextjs";
import { Button, Card, CardEyebrow } from "@/components/ds";

/**
 * Split into its own file (no server-only imports) so the dev preview
 * (src/app/dev/admin-access-denied-preview) can import it without pulling in
 * admin/page.tsx's server-side auth check — Clerk's server helpers refuse to
 * load inside a client bundle.
 */
export function AdminAccessDenied({ email }: { email: string | null }) {
  return (
    <div
      style={{
        minHeight: "100dvh",
        background: "var(--color-bg-canvas)",
        fontFamily: "var(--font-body)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-4)",
      }}
    >
      <Card
        style={{ maxWidth: "440px", width: "100%", textAlign: "center" }}
        padding="var(--pad-panel)"
      >
        {/* The system uses a mono label where a product would reach for an
            icon — there are no icons and no emoji in this brand. */}
        <CardEyebrow style={{ color: "var(--color-brand-accent)" }}>
          RESTRICTED
        </CardEyebrow>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "var(--text-h2-size)",
            fontWeight: "var(--text-h2-weight)",
            color: "var(--color-text-primary)",
            margin: "0 0 var(--space-2)",
          }}
        >
          No admin access
        </h1>
        <p
          style={{
            color: "var(--color-text-secondary)",
            fontSize: "var(--text-body-sm-size)",
            lineHeight: 1.7,
            marginBottom: "var(--gap-section)",
          }}
        >
          You&apos;re signed in as{" "}
          <span style={{ color: "var(--color-text-primary)", fontWeight: 600 }}>
            {email ?? "this account"}
          </span>
          , but this account isn&apos;t an admin.
        </p>
        <div
          style={{
            display: "flex",
            gap: "var(--gap-inline)",
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <SignOutButton redirectUrl="/admin/sign-in">
            <Button variant="primary" size="sm">
              Sign in as a different account
            </Button>
          </SignOutButton>
          <Button variant="outline" size="sm" href="/today">
            Back to app
          </Button>
        </div>
      </Card>
    </div>
  );
}
