"use client";

import { useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { Button } from "@/components/ds";
import Notice from "@/components/app/Notice";
import DeleteUserDialog from "@/components/app/DeleteUserDialog";
import AdminHeader from "@/components/app/admin/AdminHeader";
import { eyebrow as meta } from "@/components/ds/text";
import { useMediaQuery } from "@/lib/useMediaQuery";

type AdminUser = {
  id: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  onboardingCompletedAt: string | null;
  primaryGoal: string | null;
  experienceLevel: string | null;
};

// docs/admin-ui.md finding #14 / Step 3: "Below 640px, tables become stacked
// rows... Wider screens keep the table."
const STACKED_QUERY = "(max-width: 639px)";

export default function AdminConsole() {
  const { user: signedInAs } = useUser();
  const stacked = useMediaQuery(STACKED_QUERY);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/admin/users");
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Failed to load users");
      setLoading(false);
      return;
    }
    const data = await res.json();
    setUsers(data.users);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function handleDeleted() {
    setUsers((prev) => prev.filter((u) => u.id !== deleteTarget?.id));
    setDeleteTarget(null);
  }

  function onboardingLabel(u: AdminUser): string {
    return u.onboardingCompletedAt ? u.primaryGoal ?? "done" : "incomplete";
  }

  function action(u: AdminUser) {
    return u.id === signedInAs?.id ? (
      // docs/admin-ui.md finding #12: block deleting your own account on the
      // screen as well as the server.
      <span style={meta} title="You can't delete your own account.">You</span>
    ) : (
      <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(u)} style={{ color: "var(--color-status-danger)" }}>
        Delete
      </Button>
    );
  }

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AdminHeader />
      <div style={{ maxWidth: "920px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "var(--space-1)", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)" }}>Users</h1>
          <span style={meta}>{users.length} user{users.length === 1 ? "" : "s"}</span>
        </div>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "var(--space-4)" }}>
          Manage registered athletes. Deletions remove the account and all training data.
        </p>

        {error && <Notice tone="danger">{error}</Notice>}

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading users…</p>
        ) : stacked ? (
          <div>
            {users.map((u) => (
              <div key={u.id} style={stackedCard}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)" }}>
                  <span style={{ color: "var(--color-text-primary)", fontWeight: 600, wordBreak: "break-all" }}>{u.email ?? "—"}</span>
                  {action(u)}
                </div>
                <div style={{ ...meta, marginTop: "4px" }}>
                  {onboardingLabel(u).toUpperCase()} · LAST SIGN-IN: {(u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleDateString() : "NEVER").toUpperCase()}
                </div>
              </div>
            ))}
            {users.length === 0 && (
              <div style={{ ...stackedCard, color: "var(--color-text-muted)" }}>No users yet.</div>
            )}
          </div>
        ) : (
          <div style={tableCard}>
            <div style={{ ...row, ...meta, textTransform: "uppercase" }}>
              <span style={colEmail}>Email</span>
              <span style={colMeta}>Onboarding</span>
              <span style={colMeta}>Last sign-in</span>
              <span style={colAction} />
            </div>
            {users.map((u) => (
              <div key={u.id} style={row}>
                <span style={colEmail}>
                  <span style={{ color: "var(--color-text-primary)", fontWeight: 500 }}>{u.email ?? "—"}</span>
                </span>
                <span style={{ ...colMeta, color: u.onboardingCompletedAt ? "var(--color-status-success)" : "var(--color-text-muted)", fontWeight: u.onboardingCompletedAt ? 600 : 400 }}>
                  {onboardingLabel(u)}
                </span>
                <span style={{ ...colMeta, color: "var(--color-text-secondary)" }}>
                  {u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleDateString() : "never"}
                </span>
                <span style={colAction}>{action(u)}</span>
              </div>
            ))}
            {users.length === 0 && (
              <div style={{ ...row, color: "var(--color-text-muted)" }}>No users yet.</div>
            )}
          </div>
        )}
      </div>

      {deleteTarget && (
        <DeleteUserDialog
          user={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  );
}

const tableCard: React.CSSProperties = {
  background: "var(--color-bg-page)",
  border: "var(--border-hairline)",
  borderRadius: "var(--radius-lg)",
  boxShadow: "var(--shadow-card)",
  overflow: "hidden",
};

const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
  padding: "14px 18px",
  borderBottom: "var(--border-hairline)",
  fontSize: "var(--text-body-sm-size)",
};

const stackedCard: React.CSSProperties = {
  background: "var(--color-bg-page)",
  border: "var(--border-hairline)",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-card)",
  padding: "12px 16px",
  marginBottom: "var(--space-2)",
  fontSize: "var(--text-body-sm-size)",
};

const colEmail: React.CSSProperties = { flex: 2, display: "flex", alignItems: "center", gap: "8px", minWidth: 0 };
const colMeta: React.CSSProperties = { flex: 1 };
const colAction: React.CSSProperties = { flex: 1, textAlign: "right" };
