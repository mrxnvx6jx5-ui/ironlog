import { SignIn } from "@clerk/nextjs";

/**
 * Clerk-hosted sign-in. Email one-time-code and "Continue with Apple" are
 * configured in the Clerk dashboard (Apple SSO connection). New users are sent
 * to /programs; the dashboard layout's onboarding gate redirects them on to
 * /onboarding if they haven't finished setup.
 */
export default function LoginPage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#ffffff",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "system-ui, sans-serif",
        padding: "24px",
        gap: "28px",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <h1
          style={{
            fontSize: "28px",
            fontWeight: 600,
            color: "#F28500",
            letterSpacing: "-0.03em",
            margin: 0,
          }}
        >
          GymClub.app
        </h1>
        <p style={{ color: "#6b7280", fontSize: "14px", marginTop: "8px" }}>
          Sign in to track your training
        </p>
      </div>

      <SignIn
        routing="hash"
        fallbackRedirectUrl="/today"
        appearance={{
          variables: {
            colorPrimary: "#F28500",
            borderRadius: "8px",
            fontFamily: "system-ui, sans-serif",
          },
        }}
      />
    </div>
  );
}
