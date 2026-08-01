"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { estimatedProgramCostAUD } from "@/lib/ai-cost";
import { Button, Card, Input, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";

const PROGRAM_COST_AUD = estimatedProgramCostAUD();

type GenerationLog = {
  id: string;
  createdAt: string;
  modelVersion: string;
  status: string;
  programId: string | null;
  program?: { name: string; description: string; blockWeeks?: number; progression?: string; sessions: Array<{ name: string; sections: Array<{ name: string; type: string; exercises: Array<{ name: string; sets: number; reps: string; loadTarget?: number; restSeconds?: number; }> }> }> };
};

/** Generation status → Tag tone. The system has no status colours of its own;
 *  these come from the documented IronLog extension. */
const STATUS_TONE = { accepted: "success", rejected: "danger" } as const;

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

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        <Button variant="outline" size="sm" onClick={() => router.push("/programs")}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-brand-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>New program</h1>
      </div>

      <div style={{ padding: "var(--gap-section)", maxWidth: "640px", margin: "0 auto" }}>
        {generating ? (
          /* No spinner: this system restricts animation to colour transitions —
             no shimmer, no entrance animation. An honest mono status line does
             the job instead. */
          <div style={{ textAlign: "center", padding: "var(--space-8) var(--gap-section)" }}>
            <div style={{ ...eyebrow, color: "var(--color-brand-accent)", marginBottom: "var(--space-3)" }}>WORKING…</div>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", color: "var(--color-text-primary)", marginBottom: "var(--space-2)" }}>Designing your program</h2>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", lineHeight: 1.6, maxWidth: "380px", margin: "0 auto" }}>
              The AI coach is building a periodised block from your preferences, recent workouts and feedback, then plotting it onto your calendar.
              {speed === "detailed"
                ? " Detailed (Opus) plans are the most thorough and can take a minute or two — hang tight."
                : " Quick (Sonnet) plans usually take around 20–30 seconds."}
            </p>
          </div>
        ) : !draft ? (
          <>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)", lineHeight: 1.6 }}>
              The AI coach designs a periodised training block from your preferences, recent workouts and feedback — then plots it onto your calendar with rest days.
            </p>
            {error && <Notice tone="danger">{error}</Notice>}

            <Input
              label="This block's goal (optional)"
              value={blockGoal}
              onChange={(e) => setBlockGoal(e.target.value)}
              placeholder="e.g. build strength on squat & bench"
              wrapperStyle={{ marginBottom: "var(--space-3)" }}
            />
            <div style={{ marginBottom: "var(--space-3)" }}>
              <label style={labelStyle}>Block length: {weeks} weeks</label>
              <input type="range" min={4} max={12} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--color-brand-primary)" }} />
            </div>
            <Input
              label="Focus (optional)"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              placeholder="e.g. posterior chain, upper body"
              wrapperStyle={{ marginBottom: "var(--gap-section)" }}
            />

            <div style={{ marginBottom: "var(--gap-section)" }}>
              <label style={labelStyle}>Generation speed</label>
              <div style={{ display: "flex", gap: "var(--space-2)" }}>
                {([
                  ["quick", "Quick", "Faster · great quality"],
                  ["detailed", "Detailed", "Slower · best quality"],
                ] as const).map(([val, title, sub]) => (
                  <button key={val} type="button" onClick={() => setSpeed(val)}
                    style={{ flex: 1, textAlign: "left", padding: "12px 14px", borderRadius: "var(--radius-md)", cursor: "pointer",
                      border: speed === val ? "1.5px solid var(--color-brand-primary)" : "var(--border-default)",
                      background: speed === val ? "var(--color-bg-surface)" : "var(--color-bg-page)",
                      transition: "var(--transition-colors)" }}>
                    <div style={{ fontFamily: "var(--font-body)", fontSize: "14px", fontWeight: 600, color: speed === val ? "var(--color-brand-primary)" : "var(--color-text-primary)" }}>{title}</div>
                    <div style={{ ...eyebrow, marginTop: "2px" }}>{sub}</div>
                  </button>
                ))}
              </div>
            </div>

            <Notice tone="info" label="COST">
              Estimated cost: <strong>~A${PROGRAM_COST_AUD} per program</strong>. Each generation runs the AI coach — you&apos;re only charged when you generate.
            </Notice>

            <Button variant="primary" size="lg" fullWidth onClick={generate} disabled={generating} style={{ marginBottom: "var(--space-5)" }}>
              {generating ? "Generating your program…" : `Generate new training block · ~A$${PROGRAM_COST_AUD}`}
            </Button>

            {!loadingLogs && logs.length > 0 && (
              <>
                <h2 style={{ ...eyebrow, fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)", marginBottom: "12px" }}>GENERATION HISTORY</h2>
                {logs.map(log => (
                  <Card key={log.id} tone="surface" padding="14px 16px" style={{ marginBottom: "var(--space-2)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)" }}>
                    <div>
                      <div style={{ color: "var(--color-text-primary)", fontSize: "var(--text-label-size)", marginBottom: "2px" }}>{new Date(log.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</div>
                      <div style={eyebrow}>{log.modelVersion}</div>
                    </div>
                    <Tag tone={STATUS_TONE[log.status as keyof typeof STATUS_TONE] ?? "ochre"} size="sm">
                      {log.status}
                    </Tag>
                  </Card>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <Card tone="surface" padding="var(--space-3)" style={{ marginBottom: "var(--gap-section)" }}>
              <h2 style={{ fontFamily: "var(--font-display)", color: "var(--color-brand-primary)", fontSize: "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", marginBottom: "var(--space-1)" }}>{draft.program?.name}</h2>
              {draft.program?.blockWeeks ? (
                <div style={{ ...eyebrow, marginBottom: "6px" }}>{draft.program.blockWeeks}-WEEK BLOCK · REPEATS WEEKLY, AUTO-SCHEDULED WITH REST DAYS ON ACCEPT</div>
              ) : null}
              <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)" }}>{draft.program?.description}</p>
              {draft.program?.progression ? (
                <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-eyebrow-size)", marginTop: "var(--gap-inline)", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>
                  <strong>Progression:</strong> {draft.program.progression}
                </p>
              ) : null}
            </Card>

            {draft.program?.sessions.map((session, si) => (
              <Card key={si} tone="surface" padding="var(--space-3)" style={{ marginBottom: "var(--gap-inline)" }}>
                <h3 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, marginBottom: "var(--gap-inline)" }}>{session.name}</h3>
                {session.sections.map((sec, sei) => (
                  <div key={sei} style={{ marginBottom: "var(--gap-inline)" }}>
                    <div style={{ ...eyebrow, color: "var(--color-brand-accent)", marginBottom: "var(--space-1)", textTransform: "uppercase" }}>
                      {sec.name}{sec.type && sec.type !== "reps" ? ` · ${sec.type}` : ""}
                    </div>
                    {sec.exercises.map((ex, ei) => (
                      <div key={ei} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "var(--border-hairline)", gap: "var(--space-2)" }}>
                        <span style={{ color: "var(--color-text-primary)", fontSize: "var(--text-label-size)" }}>{ex.name}</span>
                        <span style={{ ...eyebrow, whiteSpace: "nowrap" }}>{ex.sets} × {ex.reps}{ex.loadTarget ? " @ " + ex.loadTarget + "kg" : ""}{ex.restSeconds ? " · " + ex.restSeconds + "s rest" : ""}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </Card>
            ))}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--gap-inline)", marginTop: "var(--gap-section)" }}>
              <Button variant="outline" onClick={() => act("reject")} disabled={acting} style={{ color: "var(--color-status-danger)", borderColor: "var(--color-status-danger)" }}>
                Reject
              </Button>
              <Button variant="primary" onClick={() => act("accept")} disabled={acting}>
                {acting ? "Saving…" : "Accept program"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { display: "block", fontFamily: "var(--font-body)", color: "var(--color-text-secondary)", fontSize: "var(--text-label-size)", fontWeight: 600, marginBottom: "7px" };
const eyebrow: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)" };
