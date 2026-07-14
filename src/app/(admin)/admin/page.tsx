import { getAdminStatus } from "@/lib/admin/auth";
import { redirect } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import Link from "next/link";
import AdminConsole from "./AdminConsole";

export default async function AdminPage() {
  const status = await getAdminStatus();
  // Anonymous visitors are already sent to /admin/sign-in by the proxy; this is
  // belt-and-suspenders.
  if (!status.user) redirect("/admin/sign-in");
  // Signed in but not on the ADMIN_EMAILS allowlist — explain why instead of a
  // bare 404, so a misconfigured allowlist is obvious to the operator.
  if (!status.isAllowlisted) return <AdminAccessDenied email={status.user.email} />;
  return <AdminConsole />;
}

function AdminAccessDenied({ email }: { email: string | null }) {
  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
      <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "28px", maxWidth: "440px", width: "100%", textAlign: "center" }}>
        <div style={{ fontSize: "34px" }}>🔒</div>
        <h1 style={{ fontSize: "18px", fontWeight: 700, color: "#111827", margin: "8px 0 6px" }}>No admin access</h1>
        <p style={{ color: "#6b7280", fontSize: "13px", lineHeight: 1.7, marginBottom: "20px" }}>
          You&apos;re signed in as{" "}
          <span style={{ color: "#111827", fontWeight: 600 }}>{email ?? "this account"}</span>, but this account isn&apos;t an admin. If you should have access, add this email to{" "}
          <code style={{ background: "#f3f4f6", border: "1px solid #e5e7eb", borderRadius: "4px", padding: "1px 5px", fontSize: "12px", color: "#374151" }}>ADMIN_EMAILS</code>{" "}
          and redeploy.
        </p>
        <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap" }}>
          <SignOutButton redirectUrl="/admin/sign-in">
            <button style={{ background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "13px", fontWeight: 600, padding: "10px 16px", cursor: "pointer" }}>
              Sign in as a different account
            </button>
          </SignOutButton>
          <Link href="/today" style={{ background: "transparent", border: "1px solid #e5e7eb", borderRadius: "8px", color: "#6b7280", fontSize: "13px", fontWeight: 600, padding: "10px 16px", textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
            Back to app
          </Link>
        </div>
      </div>
    </div>
  );
}
