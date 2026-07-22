"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { estimatedProgramCostAUD } from "@/lib/ai-cost";

const PROGRAM_COST_AUD = estimatedProgramCostAUD();

type GenerationLog = {
  id: string;
  createdAt: string;
  modelVersion: string;
  status: string;
  programId: string | null;
  program?: { name: string; description: string; blockWeeks?: number; progression?: string; sessions: Array<{ name: string; sections: Array<{ name: string; type: string; exercises: Array<{ name: string; sets: number; reps: string; loadTarget?: number; restSeconds?: number; }> }> }> };
};

export default function GeneratePage() {
  const router = useRouter();
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<GenerationLog | null>(null);
  const [logs, setLogs] = useState<GenerationLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [acting, setActing] = useState(false);
  const [blockGoal, setBlockGoal] = useState("");
  const [weeks, setWeeks] = useState(4);
  const [focus, setFocus] = useState("");
  const [speed, setSpeed] = useState<"quick" | "detailed">("detailed");

  useEffect(() => { fetchLogs(); }, []);

  async function fetchLogs() {
    const res = await fetch("/api/ai/logs");
    if (res.ok) setLogs(await res.json());
    setLoadingLogs(false);
  }

  async function generate() {
    setGenerating(true); setError(null); setDraft(null);
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ blockGoal: blockGoal.trim() || null, weeks, focus: focus.trim() || null, speed }),
    });
    if (res.ok) {
      const data = await res.json();
      setDraft({ id: data.generationId, createdAt: new Date().toISOString(), modelVersion: data.model ?? "claude-opus-4-8", status: "draft", programId: null, program: data.program });
    } else {
      try { const d = await res.json(); setError(d.error || "Generation failed"); } catch { setError("Generation failed"); }
    }
    setGenerating(false);
  }

  async function act(action: "accept" | "reject") {
    if (!draft) return;
    setActing(true);
    // Send the user's LOCAL today so the block is scheduled from the right
    // Monday in their timezone (the server otherwise sees UTC).
    const now = new Date();
    const startDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const res = await fetch("/api/ai/" + draft.id, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, startDate }),
    });
    if (res.ok) {
      setDraft(null);
      await fetchLogs();
      if (action === "accept") router.push("/today");
    }
    setActing(false);
  }

  const statusColor = (s: string) =>
    s === "accepted" ? "#16a34a" : s === "rejected" ? "#dc2626" : "#F28500";
  const statusBorderAlpha = (s: string) =>
    s === "accepted" ? "rgba(22,163,74,0.3)" : s === "rejected" ? "rgba(220,38,38,0.3)" : "rgba(242,133,0,0.3)";
  const statusBgAlpha = (s: string) =>
    s === "accepted" ? "rgba(22,163,74,0.08)" : s === "rejected" ? "rgba(220,38,38,0.08)" : "rgba(242,133,0,0.08)";

  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", fontFamily: "system-ui, sans-serif" }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ background: "#ffffff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/programs")} style={{ background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" }}>Back</button>
        <h1 style={{ color: "#F28500", fontSize: "18px", fontWeight: "600" }}>New Program</h1>
      </div>

      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto" }}>
        {generating ? (
          <div style={{ textAlign: "center", padding: "64px 20px" }}>
            <div style={{ width: "44px", height: "44px", border: "4px solid #f3f4f6", borderTopColor: "#F28500", borderRadius: "50%", margin: "0 auto 20px", animation: "spin 0.8s linear infinite" }} />
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#111827", marginBottom: "8px" }}>Designing your program…</h2>
            <p style={{ color: "#6b7280", fontSize: "13px", lineHeight: 1.6, maxWidth: "380px", margin: "0 auto" }}>
              The AI coach is building a periodised block from your preferences, recent workouts and feedback, then plotting it onto your calendar.
              {speed === "detailed"
                ? " Detailed (Opus) plans are the most thorough and can take a minute or two — hang tight."
                : " Quick (Sonnet) plans usually take around 20–30 seconds."}
            </p>
          </div>
        ) : !draft ? (
          <>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px", lineHeight: "1.6" }}>
              The AI coach designs a periodised training block from your preferences, recent workouts and feedback — then plots it onto your calendar with rest days.
            </p>
            {error && <div style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" }}>{error}</div>}

            <div style={{ marginBottom: "16px" }}>
              <label style={labelStyle}>This block&apos;s goal (optional)</label>
              <input value={blockGoal} onChange={(e) => setBlockGoal(e.target.value)} placeholder="e.g. build strength on squat &amp; bench"
                style={fieldStyle} />
            </div>
            <div style={{ marginBottom: "16px" }}>
              <label style={labelStyle}>Block length: {weeks} weeks</label>
              <input type="range" min={4} max={12} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} style={{ width: "100%" }} />
            </div>
            <div style={{ marginBottom: "20px" }}>
              <label style={labelStyle}>Focus (optional)</label>
              <input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. posterior chain, upper body"
                style={fieldStyle} />
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label style={labelStyle}>Generation speed</label>
              <div style={{ display: "flex", gap: "8px" }}>
                {([
                  ["quick", "Quick", "Faster · great quality"],
                  ["detailed", "Detailed", "Slower · best quality"],
                ] as const).map(([val, title, sub]) => (
                  <button key={val} type="button" onClick={() => setSpeed(val)}
                    style={{ flex: 1, textAlign: "left", padding: "12px 14px", borderRadius: "10px", cursor: "pointer",
                      border: "1px solid " + (speed === val ? "#F28500" : "#d1d5db"),
                      background: speed === val ? "rgba(242,133,0,0.06)" : "#fff" }}>
                    <div style={{ fontSize: "14px", fontWeight: 600, color: speed === val ? "#F28500" : "#111827" }}>{title}</div>
                    <div style={{ fontSize: "11px", color: "#9ca3af", marginTop: "2px" }}>{sub}</div>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px", background: "rgba(242,133,0,0.06)", border: "1px solid rgba(242,133,0,0.2)", borderRadius: "8px", padding: "10px 14px", marginBottom: "12px" }}>
              <span aria-hidden style={{ fontSize: "15px" }}>💳</span>
              <span style={{ color: "#9a3412", fontSize: "12px", lineHeight: 1.5 }}>
                Estimated cost: <strong>~A${PROGRAM_COST_AUD} per program</strong>. Each generation runs the AI coach — you&apos;re only charged when you generate.
              </span>
            </div>

            <button onClick={generate} disabled={generating}
              style={{ width: "100%", padding: "16px", background: generating ? "#f3f4f6" : "#F28500", color: generating ? "#9ca3af" : "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: "600", cursor: generating ? "not-allowed" : "pointer", marginBottom: "32px" }}>
              {generating ? "Generating your program..." : `Generate new training block · ~A$${PROGRAM_COST_AUD}`}
            </button>

            {!loadingLogs && logs.length > 0 && (
              <>
                <h2 style={{ color: "#9ca3af", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "12px" }}>Generation history</h2>
                {logs.map(log => (
                  <div key={log.id} style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "14px 16px", marginBottom: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ color: "#111827", fontSize: "13px", marginBottom: "2px" }}>{new Date(log.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</div>
                      <div style={{ color: "#9ca3af", fontSize: "11px", fontFamily: "monospace" }}>{log.modelVersion}</div>
                    </div>
                    <span style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "3px", border: "1px solid", color: statusColor(log.status), borderColor: statusBorderAlpha(log.status), background: statusBgAlpha(log.status) }}>
                      {log.status}
                    </span>
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <div style={{ background: "rgba(242,133,0,0.05)", border: "1px solid rgba(242,133,0,0.2)", borderRadius: "8px", padding: "16px", marginBottom: "20px" }}>
              <h2 style={{ color: "#F28500", fontSize: "16px", fontWeight: "600", marginBottom: "4px" }}>{draft.program?.name}</h2>
              {draft.program?.blockWeeks ? (
                <div style={{ color: "#9ca3af", fontSize: "12px", marginBottom: "6px" }}>{draft.program.blockWeeks}-week block · repeats weekly, auto-scheduled with rest days on accept</div>
              ) : null}
              <p style={{ color: "#6b7280", fontSize: "13px" }}>{draft.program?.description}</p>
              {draft.program?.progression ? (
                <p style={{ color: "#374151", fontSize: "12px", marginTop: "10px", whiteSpace: "pre-wrap", lineHeight: "1.5" }}>
                  <strong>Progression:</strong> {draft.program.progression}
                </p>
              ) : null}
            </div>

            {draft.program?.sessions.map((session, si) => (
              <div key={si} style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px", marginBottom: "10px" }}>
                <h3 style={{ color: "#111827", fontSize: "14px", fontWeight: "500", marginBottom: "10px" }}>{session.name}</h3>
                {session.sections.map((sec, sei) => (
                  <div key={sei} style={{ marginBottom: "10px" }}>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#F28500", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "4px" }}>
                      {sec.name}{sec.type && sec.type !== "reps" ? ` · ${sec.type}` : ""}
                    </div>
                    {sec.exercises.map((ex, ei) => (
                      <div key={ei} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid #f0f0f0" }}>
                        <span style={{ color: "#374151", fontSize: "13px" }}>{ex.name}</span>
                        <span style={{ color: "#9ca3af", fontSize: "12px" }}>{ex.sets} x {ex.reps}{ex.loadTarget ? " @ " + ex.loadTarget + "kg" : ""}{ex.restSeconds ? " · " + ex.restSeconds + "s rest" : ""}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "20px" }}>
              <button onClick={() => act("reject")} disabled={acting}
                style={{ padding: "14px", background: "transparent", color: "#dc2626", border: "1px solid rgba(220,38,38,0.3)", borderRadius: "8px", fontSize: "14px", fontWeight: "500", cursor: acting ? "not-allowed" : "pointer" }}>
                Reject
              </button>
              <button onClick={() => act("accept")} disabled={acting}
                style={{ padding: "14px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: "600", cursor: acting ? "not-allowed" : "pointer" }}>
                {acting ? "Saving..." : "Accept program"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { display: "block", color: "#6b7280", fontSize: "12px", fontWeight: 600, marginBottom: "6px" };
const fieldStyle: React.CSSProperties = { width: "100%", padding: "12px 14px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", boxSizing: "border-box", fontFamily: "inherit" };
