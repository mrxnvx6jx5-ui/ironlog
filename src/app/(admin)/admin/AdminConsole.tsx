"use client";

import { useEffect, useState } from "react";

type AdminUser = {
  id: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  onboardingCompletedAt: string | null;
  primaryGoal: string | null;
  experienceLevel: string | null;
};

export default function AdminConsole({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  async function deleteUser(id: string) {
    setDeletingId(id);
    setError(null);
    const res = await fetch("/api/admin/users", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Failed to delete user");
      setDeletingId(null);
      return;
    }
    setUsers((prev) => prev.filter((u) => u.id !== id));
    setDeletingId(null);
    setConfirmId(null);
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: "920px", margin: "0 auto", padding: "40px 24px 80px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "4px" }}>
          <h1 style={{ fontSize: "24px", fontWeight: 600, color: "#111827" }}>Admin console</h1>
          <span style={{ fontSize: "13px", color: "#6b7280" }}>{users.length} user{users.length === 1 ? "" : "s"}</span>
        </div>
        <p style={{ color: "#6b7280", fontSize: "14px", marginBottom: "24px" }}>
          Manage registered athletes. Deletions remove the account and all training data.
        </p>

        {error && <div style={errorBox}>{error}</div>}

        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading users…</p>
        ) : (
          <div style={tableCard}>
            <div style={{ ...row, fontWeight: 600, color: "#6b7280", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              <span style={colEmail}>Email</span>
              <span style={colMeta}>Onboarding</span>
              <span style={colMeta}>Last sign-in</span>
              <span style={colAction} />
            </div>
            {users.map((u) => (
              <div key={u.id} style={row}>
                <span style={colEmail}>
                  <span style={{ color: "#111827", fontWeight: 500 }}>{u.email ?? "—"}</span>
                  {u.id === currentUserId && (
                    <span style={youBadge}>you</span>
                  )}
                </span>
                <span style={{ ...colMeta, color: u.onboardingCompletedAt ? "#16a34a" : "#9ca3af" }}>
                  {u.onboardingCompletedAt
                    ? `${u.primaryGoal ?? "done"}`
                    : "incomplete"}
                </span>
                <span style={{ ...colMeta, color: "#6b7280" }}>
                  {u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleDateString() : "never"}
                </span>
                <span style={colAction}>
                  {u.id === currentUserId ? null : confirmId === u.id ? (
                    <span style={{ display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                      <button
                        onClick={() => deleteUser(u.id)}
                        disabled={deletingId === u.id}
                        style={dangerButton}
                      >
                        {deletingId === u.id ? "Deleting…" : "Confirm"}
                      </button>
                      <button onClick={() => setConfirmId(null)} disabled={deletingId === u.id} style={ghostButton}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button onClick={() => setConfirmId(u.id)} style={deleteLink}>
                      Delete
                    </button>
                  )}
                </span>
              </div>
            ))}
            {users.length === 0 && (
              <div style={{ ...row, color: "#9ca3af" }}>No users yet.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const tableCard: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: "12px",
  overflow: "hidden",
};

const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
  padding: "14px 18px",
  borderBottom: "1px solid #f3f4f6",
  fontSize: "14px",
};

const colEmail: React.CSSProperties = { flex: 2, display: "flex", alignItems: "center", gap: "8px", minWidth: 0 };
const colMeta: React.CSSProperties = { flex: 1 };
const colAction: React.CSSProperties = { flex: 1, textAlign: "right" };

const youBadge: React.CSSProperties = {
  fontSize: "11px",
  fontWeight: 600,
  color: "#F28500",
  background: "rgba(242,133,0,0.1)",
  borderRadius: "999px",
  padding: "2px 8px",
};

const errorBox: React.CSSProperties = {
  background: "rgba(220,38,38,0.08)",
  border: "1px solid rgba(220,38,38,0.25)",
  borderRadius: "6px",
  padding: "12px 14px",
  color: "#dc2626",
  fontSize: "13px",
  marginBottom: "16px",
};

const deleteLink: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "#dc2626",
  fontSize: "13px",
  fontWeight: 500,
  cursor: "pointer",
};

const dangerButton: React.CSSProperties = {
  background: "#dc2626",
  color: "#fff",
  border: "none",
  borderRadius: "6px",
  padding: "6px 12px",
  fontSize: "13px",
  fontWeight: 600,
  cursor: "pointer",
};

const ghostButton: React.CSSProperties = {
  background: "transparent",
  color: "#6b7280",
  border: "1px solid #d1d5db",
  borderRadius: "6px",
  padding: "6px 12px",
  fontSize: "13px",
  cursor: "pointer",
};
