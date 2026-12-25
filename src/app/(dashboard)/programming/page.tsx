"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card } from "@/components/ds";
import { eyebrow, muted, pageTitle } from "@/components/ds/text";

type ProgrammedExercise = {
  name: string;
  prescriptions: number;
  setsPerCycle: number;
  sessions: string[];
};

/** Index of everything programmed in a live block; each row opens its adherence detail. */
export default function ProgrammingPage() {
  const router = useRouter();
  const [exercises, setExercises] = useState<ProgrammedExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

  useEffect(() => {
    fetch("/api/programming")
      .then((res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        return res.json();
      })
      .then((data) => { if (data?.exercises) setExercises(data.exercises); setLoading(false); })
      .catch(() => setLoading(false));
  }, [router]);

  const needle = q.trim().toLowerCase();
  const shown = needle ? exercises.filter((e) => e.name.toLowerCase().includes(needle)) : exercises;

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
      <h1 style={pageTitle}>Programming</h1>
      <p style={{ ...muted, marginBottom: "var(--space-4)" }}>
        What each exercise is prescribed to do, and how much of it you actually did.
      </p>

      {loading ? (
        <p style={muted}>Loading…</p>
      ) : exercises.length === 0 ? (
        <Card>
          <p style={muted}>
            Nothing is programmed in a live block yet. Generate or build a program and its
            exercises will appear here.
          </p>
          <div style={{ marginTop: "var(--space-3)" }}>
            <Button variant="primary" size="sm" onClick={() => router.push("/generate")}>
              Create a program
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter exercises"
            aria-label="Filter exercises"
            style={{
              width: "100%", padding: "10px 12px", marginBottom: "var(--space-3)",
              border: "var(--border-default)", borderRadius: "var(--radius-sm)",
              fontFamily: "var(--font-body)", fontSize: "14px",
              color: "var(--color-text-primary)", background: "var(--color-bg-page)",
              boxSizing: "border-box", outline: "none", transition: "var(--transition-colors)",
            }}
          />

          {shown.length === 0 ? (
            <p style={muted}>No programmed exercise matches “{q}”.</p>
          ) : (
            shown.map((e) => (
              <button
                key={e.name}
                type="button"
                onClick={() => router.push(`/programming/${encodeURIComponent(e.name)}`)}
                style={{
                  display: "block", width: "100%", textAlign: "left", cursor: "pointer",
                  background: "var(--color-bg-page)", border: "var(--border-hairline)",
                  borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-card)",
                  padding: "var(--space-3)", marginBottom: "var(--space-2)",
                  transition: "var(--transition-colors)", font: "inherit",
                }}
              >
                <div style={{ fontSize: "16px", fontWeight: 600, color: "var(--color-text-primary)" }}>{e.name}</div>
                <div style={{ ...eyebrow, marginTop: "4px" }}>
                  {e.setsPerCycle} SET{e.setsPerCycle === 1 ? "" : "S"} PER CYCLE ·{" "}
                  {e.sessions.join(", ").toUpperCase()}
                </div>
              </button>
            ))
          )}
        </>
      )}
      </div>
    </div>
  );
}
