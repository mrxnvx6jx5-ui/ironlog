import { SignIn } from "@clerk/nextjs";

export default function AdminSignInPage() {
  return (
    <div
      style={{
        minHeight: "100dvh",
        background: "var(--color-bg-canvas)",
        fontFamily: "var(--font-body)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "var(--gap-section)",
        padding: "var(--space-4)",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "var(--text-h3-size)",
            fontWeight: 700,
            color: "var(--color-text-primary)",
            marginBottom: "var(--space-1)",
          }}
        >
          GymClub.app admin
        </h1>
        <p
          style={{
            color: "var(--color-text-secondary)",
            fontSize: "var(--text-body-sm-size)",
          }}
        >
          Sign in with an authorised admin account.
        </p>
      </div>
      {/* Literal values mirroring the tokens — Clerk renders outside our tree. */}
      <SignIn
        fallbackRedirectUrl="/admin"
        signUpUrl="/admin/sign-in"
        appearance={{
          variables: {
            colorPrimary: "#C6892E", // Ochre
            colorPrimaryForeground: "#F4EEE1", // Bone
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
