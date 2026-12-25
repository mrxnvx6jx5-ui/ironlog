import { SignIn } from "@clerk/nextjs";

/**
 * Clerk-hosted sign-in. Email one-time-code and password are configured in
 * the Clerk dashboard. Apple SSO was retired in the move to a production
 * Clerk instance (the one formerly-Apple-SSO user was migrated to password
 * auth instead) — don't re-add it without deliberately redoing the Apple
 * Developer + Clerk setup. New users are sent to /programs; the dashboard
 * layout's onboarding gate redirects them on to /onboarding if they haven't
 * finished setup.
 */
export default function LoginPage() {
  return (
    <div
      style={{
        minHeight: "100dvh",
        background: "var(--color-bg-canvas)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "var(--font-body)",
        padding: "var(--space-4)",
        gap: "28px",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "var(--text-h2-size)",
            fontWeight: "var(--text-h2-weight)",
            color: "var(--color-brand-primary)",
            letterSpacing: "-0.01em",
            margin: 0,
          }}
        >
          GymClub.app
        </h1>
        <p
          style={{
            color: "var(--color-text-secondary)",
            fontSize: "var(--text-body-sm-size)",
            marginTop: "var(--space-2)",
          }}
        >
          Sign in to track your training
        </p>
      </div>

      {/* Clerk renders in its own tree, so it takes literal values rather than
          our tokens. These mirror --color-brand-primary and --radius-sm. */}
      <SignIn
        routing="hash"
        fallbackRedirectUrl="/today"
        appearance={{
          variables: {
            colorPrimary: "#C6892E", // Ochre
            // #11's fix, mirrored here: Bone on Ochre is 2.59:1 and fails AA.
            // ironlog-mobile.css redefines --color-text-on-primary to
            // Bark-950 (4.92:1) for the same reason, but Clerk's own widget
            // can't read that token — this literal needed the same fix.
            colorPrimaryForeground: "#2E271F", // Bark-950
            colorBackground: "#F4EEE1",
            colorForeground: "#3B342C", // Ironbark
            colorMutedForeground: "#5C503F", // Bark
            colorBorder: "#D9CCB2", // Dune
            colorInput: "#F4EEE1",
            colorInputForeground: "#3B342C",
            colorRing: "#4E827F", // Eucalypt — focus
            colorDanger: "#A33A28", // Clay
            colorSuccess: "#5E7343", // Moss
            borderRadius: "8px",
            fontFamily: "var(--font-body)",
          },
        }}
      />
    </div>
  );
}
