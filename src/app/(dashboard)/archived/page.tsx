"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";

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

  const s = {
    ghost: { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", fontSize: "12px", color: "#6b7280", padding: "6px 12px", cursor: "pointer" },
    btn: { background: "#F28500", color: "#fff", border: "none", borderRadius: "6px", fontSize: "12px", fontWeight: "600" as const, padding: "6px 12px", cursor: "pointer" },
    danger: { background: "transparent", border: "1px solid rgba(220,38,38,0.3)", borderRadius: "6px", fontSize: "12px", color: "#dc2626", padding: "6px 12px", cursor: "pointer" },
  };

  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#ffffff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/programs")} style={s.ghost}>← Programs</button>
        <h1 style={{ color: "#111827", fontSize: "16px", fontWeight: "500" }}>Archived programs</h1>
      </div>

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
          <div style={{ background: "#fff", borderRadius: "12px", padding: "24px", maxWidth: "320px", width: "calc(100% - 32px)", boxShadow: "0 20px 60px rgba(0,0,0,0.15)" }}>
            <h2 style={{ color: "#111827", fontSize: "16px", fontWeight: "600", marginBottom: "8px" }}>Delete program?</h2>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px", lineHeight: "1.6" }}>This will permanently delete the program, all sessions, exercises, and workout history. This cannot be undone.</p>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setConfirmDelete(null)} style={{ ...s.ghost, flex: 1, textAlign: "center" as const }}>Cancel</button>
              <button onClick={() => deleteProgram(confirmDelete)} disabled={!!acting} style={{ flex: 1, padding: "8px", background: "#dc2626", color: "#fff", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600" as const, cursor: "pointer" }}>
                {acting === confirmDelete ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto" }}>
        {loading ? (
          <p style={{ color: "#9ca3af", textAlign: "center", padding: "40px 0" }}>Loading...</p>
        ) : programs.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 0" }}>
            <p style={{ color: "#9ca3af", fontSize: "14px", marginBottom: "16px" }}>No archived programs</p>
            <button onClick={() => router.push("/programs")} style={s.btn}>Back to programs</button>
          </div>
        ) : programs.map(p => (
          <div key={p.id} style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px 20px", marginBottom: "10px" }}>
            <h3 style={{ color: "#111827", fontSize: "15px", fontWeight: "500", marginBottom: "4px" }}>{p.name}</h3>
            {p.goal && <p style={{ color: "#6b7280", fontSize: "12px", marginBottom: "4px" }}>🎯 {p.goal}</p>}
            <p style={{ color: "#9ca3af", fontSize: "11px", marginBottom: "10px" }}>
              {p.sessions.length} session{p.sessions.length !== 1 ? "s" : ""} · {p.sessions.reduce((a, s) => a + s.exercises.length, 0)} exercises
              {p.completedAt && ` · Completed ${new Date(p.completedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`}
            </p>
            <div style={{ display: "flex", gap: "6px" }}>
              <button onClick={() => restore(p.id)} disabled={!!acting} style={{ ...s.btn, opacity: acting === p.id ? 0.7 : 1 }}>
                {acting === p.id ? "Restoring..." : "Restore"}
              </button>
              <button onClick={() => setConfirmDelete(p.id)} style={s.danger}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
