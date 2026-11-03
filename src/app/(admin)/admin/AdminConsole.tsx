"use client";

import { useEffect, useState } from "react";
import { Button, Link } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow as meta } from "@/components/ds/text";

type AdminUser = {
  id: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  onboardingCompletedAt: string | null;
  primaryGoal: string | null;
  experienceLevel: string | null;
};

export default function AdminConsole() {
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
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: "920px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "var(--space-1)", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)" }}>Admin console</h1>
          <div style={{ display: "flex", gap: "12px", alignItems: "baseline" }}>
            <Link href="/admin/library" arrow style={{ fontSize: "var(--text-label-size)" }}>Exercise library</Link>
            <Link href="/admin/coaching" arrow style={{ fontSize: "var(--text-label-size)" }}>AI coaching</Link>
            <Link href="/admin/coaching/hamish" arrow style={{ fontSize: "var(--text-label-size)" }}>Primary athlete</Link>
            <Link href="/admin/malvern-fc" arrow style={{ fontSize: "var(--text-label-size)" }}>Malvern FC</Link>
            <Link href="/admin/malvern-fc/rules" arrow style={{ fontSize: "var(--text-label-size)" }}>Malvern FC rules</Link>
            <span style={meta}>{users.length} user{users.length === 1 ? "" : "s"}</span>
          </div>
        </div>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "var(--space-4)" }}>
          Manage registered athletes. Deletions remove the account and all training data.
        </p>

        {error && <Notice tone="danger">{error}</Notice>}

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading users…</p>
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
                  {u.onboardingCompletedAt
                    ? `${u.primaryGoal ?? "done"}`
                    : "incomplete"}
                </span>
                <span style={{ ...colMeta, color: "var(--color-text-secondary)" }}>
                  {u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleDateString() : "never"}
                </span>
                <span style={colAction}>
                  {confirmId === u.id ? (
                    <span style={{ display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                      <Button variant="danger" size="sm" onClick={() => deleteUser(u.id)} disabled={deletingId === u.id}>
                        {deletingId === u.id ? "Deleting…" : "Confirm"}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setConfirmId(null)} disabled={deletingId === u.id}>
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setConfirmId(u.id)} style={{ color: "var(--color-status-danger)" }}>
                      Delete
                    </Button>
                  )}
                </span>
              </div>
            ))}
            {users.length === 0 && (
              <div style={{ ...row, color: "var(--color-text-muted)" }}>No users yet.</div>
            )}
          </div>
        )}
      </div>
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


const colEmail: React.CSSProperties = { flex: 2, display: "flex", alignItems: "center", gap: "8px", minWidth: 0 };
const colMeta: React.CSSProperties = { flex: 1 };
const colAction: React.CSSProperties = { flex: 1, textAlign: "right" };
