"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card } from "@/components/ds";

type Exercise = { id: string; name: string; sets: number; reps: string; };
type Session = { id: string; name: string; exercises: Exercise[]; };
type Program = { id: string; name: string; goal: string | null; completedAt: string | null; updatedAt: string; sessions: Session[]; };

export default function ArchivedPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const router = useRouter();

  const fetchArchived = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/programs/archived");
    if (res.status === 401) { router.push("/login"); return; }
    setPrograms(res.ok ? await res.json() : []);
    setLoading(false);
  }, [router]);

  useEffect(() => { fetchArchived(); }, [fetchArchived]);

  async function restore(id: string) {
    setActing(id);
    await fetch(`/api/programs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore" }),
    });
    await fetchArchived();
    setActing(null);
  }

  async function deleteProgram(id: string) {
    setActing(id);
    await fetch(`/api/programs/${id}`, { method: "DELETE" });
    setConfirmDelete(null);
    await fetchArchived();
    setActing(null);
  }

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        {/* Archived is only ever reached from the manage screen's "Archived"
            button, so that — not the calendar — is where Back actually
            belongs. router.back() would work too, but this page never has a
            second entry point to make that necessary. */}
        <Button variant="outline" size="sm" onClick={() => router.push("/programs/manage")}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>Archived programs</h1>
      </div>

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(59,52,44,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "var(--space-3)" }}>
          <Card padding="var(--space-4)" style={{ maxWidth: "340px", width: "100%", boxShadow: "var(--shadow-md)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, marginBottom: "var(--space-2)" }}>Delete program?</h2>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)", lineHeight: 1.6 }}>This will permanently delete the program, all sessions, exercises, and workout history. This cannot be undone.</p>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)} style={{ flex: 1 }}>Cancel</Button>
              <Button variant="danger" size="sm" onClick={() => deleteProgram(confirmDelete)} disabled={!!acting} style={{ flex: 1 }}>
                {acting === confirmDelete ? "Deleting…" : "Delete"}
              </Button>
            </div>
          </Card>
        </div>
      )}

      <div style={{ padding: "var(--gap-section)", maxWidth: "640px", margin: "0 auto" }}>
        {loading ? (
          <p style={{ color: "var(--color-text-muted)", textAlign: "center", padding: "var(--space-6) 0" }}>Loading…</p>
        ) : programs.length === 0 ? (
          <div style={{ textAlign: "center", padding: "var(--space-8) 0" }}>
            <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-3)" }}>No archived programs</p>
            <Button variant="primary" size="sm" onClick={() => router.push("/programs/manage")}>Manage programs</Button>
          </div>
        ) : programs.map(p => (
          <Card key={p.id} tone="surface" padding="var(--space-3) var(--gap-section)" style={{ marginBottom: "var(--gap-inline)" }}>
            <h3 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, marginBottom: "var(--space-1)" }}>{p.name}</h3>
            {p.goal && <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-1)" }}>{p.goal}</p>}
            <p style={{ fontFamily: "var(--font-mono)", color: "var(--color-text-muted)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", marginBottom: "var(--gap-inline)" }}>
              {p.sessions.length} session{p.sessions.length !== 1 ? "s" : ""} · {p.sessions.reduce((a, s) => a + s.exercises.length, 0)} exercises
              {p.completedAt && ` · Completed ${new Date(p.completedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`}
            </p>
            <div style={{ display: "flex", gap: "6px" }}>
              <Button variant="outline" size="sm" onClick={() => router.push(`/programs/${p.id}/summary`)}>Summary</Button>
              <Button variant="primary" size="sm" onClick={() => restore(p.id)} disabled={!!acting}>
                {acting === p.id ? "Restoring…" : "Restore"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(p.id)} style={{ color: "var(--color-status-danger)" }}>Delete</Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
