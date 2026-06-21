"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

type GenerationLog = {
  id: string;
  createdAt: string;
  modelVersion: string;
  status: string;
  programId: string | null;
  program?: { name: string; description: string; sessions: Array<{ name: string; exercises: Array<{ name: string; sets: number; reps: string; loadTarget?: number; }> }> };
};

export default function GeneratePage() {
  const router = useRouter();
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<GenerationLog | null>(null);
  const [logs, setLogs] = useState<GenerationLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [acting, setActing] = useState(false);

  useEffect(() => { fetchLogs(); }, []);

  async function fetchLogs() {
    const res = await fetch("/api/ai/logs");
    if (res.ok) setLogs(await res.json());
    setLoadingLogs(false);
  }

  async function generate() {
    setGenerating(true); setError(null); setDraft(null);
    const res = await fetch("/api/ai", { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setDraft({ id: data.generationId, createdAt: new Date().toISOString(), modelVersion: "claude-sonnet-4-6", status: "draft", programId: null, program: data.program });
    } else {
      try { const d = await res.json(); setError(d.error || "Generation failed"); } catch { setError("Generation failed"); }
    }
    setGenerating(false);
  }

  async function act(action: "accept" | "reject") {
    if (!draft) return;
    setActing(true);
    const res = await fetch("/api/ai/" + draft.id, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setDraft(null);
      await fetchLogs();
      if (action === "accept") router.push("/programs");
    }
    setActing(false);
  }

  return (
    <div style={{ minHeight: "100vh", background: "#0f0f0f", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#1a1a1a", borderBottom: "1px solid #2e2e2e", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/programs")} style={{ background: "transparent", border: "1px solid #3a3a3a", borderRadius: "6px", color: "#999", fontSize: "12px", padding: "6px 12px", cursor: "pointer" }}>Back</button>
        <h1 style={{ color: "#e8ff47", fontSize: "18px", fontWeight: "600" }}>AI Coach</h1>
      </div>

      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto" }}>
        {!draft ? (
          <>
            <p style={{ color: "#666", fontSize: "13px", marginBottom: "20px", lineHeight: "1.6" }}>
              The AI coach analyses your recent workouts and feedback to generate a personalised training block.
            </p>
            {error && <div style={{ background: "rgba(255,85,85,0.1)", border: "1px solid rgba(255,85,85,0.3)", borderRadius: "6px", padding: "12px", color: "#ff8080", fontSize: "13px", marginBottom: "16px" }}>{error}</div>}
            <button onClick={generate} disabled={generating}
              style={{ width: "100%", padding: "16px", background: generating ? "#333" : "#e8ff47", color: generating ? "#666" : "#000", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: "600", cursor: generating ? "not-allowed" : "pointer", marginBottom: "32px" }}>
              {generating ? "Generating your program..." : "Generate new training block"}
            </button>

            {!loadingLogs && logs.length > 0 && (
              <>
                <h2 style={{ color: "#999", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "12px" }}>Generation history</h2>
                {logs.map(log => (
                  <div key={log.id} style={{ background: "#1a1a1a", border: "1px solid #2e2e2e", borderRadius: "8px", padding: "14px 16px", marginBottom: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ color: "#f0f0f0", fontSize: "13px", marginBottom: "2px" }}>{new Date(log.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</div>
                      <div style={{ color: "#555", fontSize: "11px", fontFamily: "monospace" }}>{log.modelVersion}</div>
                    </div>
                    <span style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "3px", border: "1px solid", color: log.status === "accepted" ? "#4dff91" : log.status === "rejected" ? "#ff5555" : "#e8ff47", borderColor: log.status === "accepted" ? "rgba(77,255,145,0.3)" : log.status === "rejected" ? "rgba(255,85,85,0.3)" : "rgba(232,255,71,0.3)", background: log.status === "accepted" ? "rgba(77,255,145,0.1)" : log.status === "rejected" ? "rgba(255,85,85,0.1)" : "rgba(232,255,71,0.1)" }}>
                      {log.status}
                    </span>
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <div style={{ background: "rgba(232,255,71,0.05)", border: "1px solid rgba(232,255,71,0.2)", borderRadius: "8px", padding: "16px", marginBottom: "20px" }}>
              <h2 style={{ color: "#e8ff47", fontSize: "16px", fontWeight: "600", marginBottom: "4px" }}>{draft.program?.name}</h2>
              <p style={{ color: "#666", fontSize: "13px" }}>{draft.program?.description}</p>
            </div>

            {draft.program?.sessions.map((session, si) => (
              <div key={si} style={{ background: "#1a1a1a", border: "1px solid #2e2e2e", borderRadius: "8px", padding: "16px", marginBottom: "10px" }}>
                <h3 style={{ color: "#f0f0f0", fontSize: "14px", fontWeight: "500", marginBottom: "10px" }}>{session.name}</h3>
                {session.exercises.map((ex, ei) => (
                  <div key={ei} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #222" }}>
                    <span style={{ color: "#ccc", fontSize: "13px" }}>{ex.name}</span>
                    <span style={{ color: "#666", fontSize: "12px" }}>{ex.sets} x {ex.reps}{ex.loadTarget ? " @ " + ex.loadTarget + "kg" : ""}</span>
                  </div>
                ))}
              </div>
            ))}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "20px" }}>
              <button onClick={() => act("reject")} disabled={acting}
                style={{ padding: "14px", background: "transparent", color: "#ff5555", border: "1px solid rgba(255,85,85,0.3)", borderRadius: "8px", fontSize: "14px", fontWeight: "500", cursor: acting ? "not-allowed" : "pointer" }}>
                Reject
              </button>
              <button onClick={() => act("accept")} disabled={acting}
                style={{ padding: "14px", background: "#e8ff47", color: "#000", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: "600", cursor: acting ? "not-allowed" : "pointer" }}>
                {acting ? "Saving..." : "Accept program"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
