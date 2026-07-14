import { SignIn } from "@clerk/nextjs";

export default function AdminSignInPage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#f9fafb",
        fontFamily: "system-ui, sans-serif",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "20px",
        padding: "24px",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <h1 style={{ fontSize: "20px", fontWeight: 600, color: "#111827", marginBottom: "4px" }}>
          GymClub.app admin
        </h1>
        <p style={{ color: "#6b7280", fontSize: "13px" }}>
          Sign in with an authorised admin account.
        </p>
      </div>
      <SignIn fallbackRedirectUrl="/admin" signUpUrl="/admin/sign-in" />
    </div>
  );
}
