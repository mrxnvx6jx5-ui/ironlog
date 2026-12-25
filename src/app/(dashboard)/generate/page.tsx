"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { estimatedProgramCostAUD } from "@/lib/ai-cost";
import { Button, Card, Input, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow } from "@/components/ds/text";
import { describePrescription } from "@/lib/workout/duration";
import { parseWeekFocus, type FocusLabel, type WeekFocus } from "@/lib/programs/week-focus";
import { dateKey } from "@/lib/programs/schedule";

const PROGRAM_COST_AUD = estimatedProgramCostAUD();

type GenerationLog = {
  id: string;
  createdAt: string;
  modelVersion: string;
  status: string;
  programId: string | null;
  program?: {
    name: string; description: string; blockWeeks?: number; progression?: string;
    weekFocus?: Array<{ week: number; focus: FocusLabel; detail: string }> | null;
    gaps?: string[];
    sessions: Array<{ name: string; sections: Array<{ name: string; type: string; exercises: Array<{ name: string; sets: number; reps: string; durationSeconds?: number | null; distanceMeters?: number | null; loadTarget?: number; restSeconds?: number; }> }> }>;
  };
};

/** Brand-toned, not status-toned — a deload is a planned part of the block,
 *  not a warning. Mirrors WeekFocusBadge's palette. */
const FOCUS_TONE: Record<string, "eucalypt" | "sunburn" | "ochre" | "gumleaf" | "neutral"> = {
  Deload: "eucalypt", Peak: "sunburn", Intensification: "ochre", Accumulation: "gumleaf",
  Technique: "neutral", Progression: "neutral",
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
    const startDate = dateKey(new Date());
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

  // The declared plan (weekFocus) is authoritative when the model gave one —
  // same "declared beats derived" rule as everywhere else this data is read
  // (see lib/programs/week-focus). Falling back to parsing the prose keeps
  // this readable even the rare time weekFocus is missing. Declared entries
  // key the field "focus"; WeekFocus (what the parser returns) calls the same
  // thing "label" — reconciled here rather than renaming one of the two.
  const declaredWeeks = draft?.program?.weekFocus;
  const weekRows: WeekFocus[] =
    declaredWeeks && declaredWeeks.length > 0
      ? declaredWeeks.map((w) => ({ week: w.week, label: w.focus, detail: w.detail }))
      : parseWeekFocus(draft?.program?.progression);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        {/* Reached from the profile menu, Today, Manage programs and
            Programming — router.back() is the only destination that's right
            from all of them. */}
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>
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
                : " Quick (Haiku) plans usually take around 10–20 seconds."}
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
                    {/* Not --color-brand-primary (Ochre) when selected — same
                        2.6:1 AA failure as #11, and the border already
                        carries the selected state without relying on this
                        text's colour too. */}
                    <div style={{ fontFamily: "var(--font-body)", fontSize: "14px", fontWeight: 600, color: "var(--color-text-primary)" }}>{title}</div>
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
            </Card>

            {/* Week by week, one row each — the same plan used to arrive as a
                single semicolon-joined paragraph ("Wk1 3x8 @RPE7; Wk2 +2.5-5%
                load; Wk3 add a set; Wk4 deload -40% volume"), which read as a
                wall of text exactly when the athlete most wants to skim it. */}
            {weekRows.length > 0 && (
              <>
                <h2 style={{ ...eyebrow, marginBottom: "var(--space-2)" }}>WEEK BY WEEK</h2>
                <Card tone="surface" padding="var(--space-3)" style={{ marginBottom: "var(--gap-section)" }}>
                  <div style={{ display: "grid", gap: "var(--space-2)" }}>
                    {weekRows.map((w, i) => (
                      <div
                        key={w.week}
                        style={{
                          display: "flex", alignItems: "baseline", gap: "var(--space-2)", flexWrap: "wrap",
                          padding: "var(--space-2) 0",
                          borderTop: i === 0 ? "none" : "var(--border-hairline)",
                        }}
                      >
                        <span style={{ ...eyebrow, minWidth: "52px", flexShrink: 0 }}>WK {w.week}</span>
                        <Tag tone={FOCUS_TONE[w.label] ?? "neutral"} size="sm">{w.label}</Tag>
                        <span style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-label-size)", lineHeight: 1.5, flex: "1 1 200px" }}>{w.detail}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              </>
            )}

            {/* What the model couldn't find in the library — surfaced rather
                than silently substituted, so a swap reads as a deliberate
                choice instead of a surprise on session one. */}
            {(draft.program?.gaps?.length ?? 0) > 0 && (
              <Notice tone="info" label="SUBSTITUTED" style={{ marginBottom: "var(--gap-section)" }}>
                <ul style={{ margin: 0, paddingLeft: "18px", lineHeight: 1.6 }}>
                  {draft.program!.gaps!.map((g, i) => <li key={i}>{g}</li>)}
                </ul>
              </Notice>
            )}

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
                        <span style={{ ...eyebrow, whiteSpace: "nowrap" }}>{describePrescription(ex.sets, ex.reps, ex.durationSeconds, ex.distanceMeters)}{ex.loadTarget ? " @ " + ex.loadTarget + "kg" : ""}{ex.restSeconds ? " · " + ex.restSeconds + "s rest" : ""}</span>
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
