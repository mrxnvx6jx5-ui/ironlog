"use client";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";

type Exercise = { id: string; name: string; sets: number; reps: string; loadTarget: number | null; };
type Session = { id: string; name: string; exercises: Exercise[]; };
type SetEntry = { reps: string; load: string; done: boolean; };
type Feedback = { energy: number; sleep: number; soreness: number; motivation: number; difficulty: number; notes: string; };

function LogWorkoutInner() {
  const params = useSearchParams();
  const router = useRouter();
  const sessionId = params.get("sessionId");
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [sets, setSets] = useState<Record<string, SetEntry[]>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [workoutLogId, setWorkoutLogId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>({ energy: 3, sleep: 3, soreness: 3, motivation: 3, difficulty: 3, notes: "" });

  useEffect(() => {
    if (!sessionId) { router.push("/programs"); return; }
    fetch("/api/sessions/" + sessionId)
      .then(res => { if (!res.ok) { router.push("/programs"); return null; } return res.json(); })
      .then(data => {
        if (!data) return;
        setSession(data);
        const init: Record<string, SetEntry[]> = {};
        data.exercises.forEach((ex: Exercise) => {
          init[ex.id] = Array.from({ length: ex.sets }, () => ({ reps: ex.reps.split("-")[0], load: ex.loadTarget?.toString() || "", done: false }));
        });
        setSets(init);
        setLoading(false);
      });
  }, [sessionId, router]);

  function updateSet(exId: string, i: number, field: "reps" | "load", val: string) {
    setSets(prev => ({ ...prev, [exId]: prev[exId].map((s, j) => j === i ? { ...s, [field]: val } : s) }));
  }
  function toggleSet(exId: string, i: number) {
    setSets(prev => ({ ...prev, [exId]: prev[exId].map((s, j) => j === i ? { ...s, done: !s.done } : s) }));
  }

  async function finishWorkout() {
    if (!session) return;
    setSaving(true); setError(null);
    const allSets = session.exercises.flatMap(ex =>
      (sets[ex.id] || []).filter(s => s.done).map((s, idx) => ({
        exerciseId: ex.id, setNumber: idx + 1, reps: parseInt(s.reps) || 0, load: parseFloat(s.load) || 0,
      }))
    );
    const res = await fetch("/api/sessions/log", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.id, sets: allSets }),
    });
    if (res.ok) {
      const log = await res.json();
      setWorkoutLogId(log.id);
      setShowFeedback(true);
      setSaving(false);
    } else {
      try { const d = await res.json(); setError(d.error || "Failed to save"); } catch { setError("Failed to save"); }
      setSaving(false);
    }
  }

  async function submitFeedback() {
    setSaving(true);
    await fetch("/api/feedback", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workoutLogId, energyLevel: feedback.energy, sleepQuality: feedback.sleep, soreness: feedback.soreness, motivation: feedback.motivation, perceivedDifficulty: feedback.difficulty, notes: feedback.notes || undefined }),
    });
    router.push("/programs");
  }

  if (loading) return <div style={{ minHeight: "100vh", background: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}><p style={{ color: "#9ca3af" }}>Loading...</p></div>;

  const ratingKeys = [
    { key: "energy", label: "Energy level" },
    { key: "sleep", label: "Sleep quality" },
    { key: "soreness", label: "Soreness" },
    { key: "motivation", label: "Motivation" },
    { key: "difficulty", label: "Perceived difficulty" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#ffffff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/programs")} style={{ background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" }}>Back</button>
        <h1 style={{ color: "#111827", fontSize: "16px", fontWeight: "500" }}>{showFeedback ? "How did that go?" : session?.name}</h1>
      </div>
      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto" }}>
        {showFeedback ? (
          <>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "24px" }}>Your feedback trains the AI coach.</p>
            {ratingKeys.map(({ key, label }) => (
              <div key={key} style={{ marginBottom: "20px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                  <label style={{ color: "#6b7280", fontSize: "13px" }}>{label}</label>
                  <span style={{ color: "#F28500", fontSize: "13px", fontWeight: "500" }}>{(feedback as Record<string, unknown>)[key] as number}/5</span>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  {[1,2,3,4,5].map(n => (
                    <button key={n} onClick={() => setFeedback(prev => ({ ...prev, [key]: n }))}
                      style={{ flex: 1, padding: "12px 0", border: "1px solid", borderColor: (feedback as Record<string, unknown>)[key] === n ? "#F28500" : "#e5e7eb", background: (feedback as Record<string, unknown>)[key] === n ? "#F28500" : "transparent", color: (feedback as Record<string, unknown>)[key] === n ? "#fff" : "#6b7280", borderRadius: "6px", fontSize: "14px", cursor: "pointer" }}>{n}</button>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", color: "#6b7280", fontSize: "13px", marginBottom: "8px" }}>Notes (optional)</label>
              <textarea value={feedback.notes} onChange={e => setFeedback(prev => ({ ...prev, notes: e.target.value }))} placeholder="How did the session feel?" rows={3}
                style={{ width: "100%", background: "#fafafa", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "10px 12px", outline: "none", resize: "vertical" }} />
            </div>
            <button onClick={submitFeedback} disabled={saving} style={{ width: "100%", padding: "16px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: "600", cursor: "pointer", marginBottom: "12px" }}>
              {saving ? "Saving..." : "Save feedback"}
            </button>
            <button onClick={() => router.push("/programs")} style={{ width: "100%", padding: "12px", background: "transparent", color: "#9ca3af", border: "1px solid #e5e7eb", borderRadius: "8px", fontSize: "14px", cursor: "pointer" }}>Skip</button>
          </>
        ) : (
          <>
            {session?.exercises.map(ex => (
              <div key={ex.id} style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px", marginBottom: "12px" }}>
                <h3 style={{ color: "#111827", fontSize: "14px", fontWeight: "500", marginBottom: "12px" }}>{ex.name}</h3>
                <div style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px", gap: "6px", marginBottom: "6px" }}>
                  <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>SET</div>
                  <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>REPS</div>
                  <div style={{ color: "#9ca3af", fontSize: "10px", textAlign: "center" }}>KG</div>
                  <div></div>
                </div>
                {(sets[ex.id] || []).map((set, idx) => (
                  <div key={idx} style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px", gap: "6px", marginBottom: "6px", alignItems: "center" }}>
                    <div style={{ color: set.done ? "#F28500" : "#9ca3af", fontSize: "13px", textAlign: "center", fontWeight: "500" }}>{idx + 1}</div>
                    <input value={set.reps} onChange={e => updateSet(ex.id, idx, "reps", e.target.value)} style={{ background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
                    <input value={set.load} onChange={e => updateSet(ex.id, idx, "load", e.target.value)} placeholder="0" style={{ background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }} />
                    <button onClick={() => toggleSet(ex.id, idx)} style={{ background: set.done ? "#F28500" : "transparent", border: "1px solid " + (set.done ? "#F28500" : "#e5e7eb"), borderRadius: "6px", width: "36px", height: "36px", cursor: "pointer", fontSize: "14px", color: set.done ? "#fff" : "transparent" }}>{set.done ? "✓" : ""}</button>
                  </div>
                ))}
              </div>
            ))}
            {error && <p style={{ color: "#dc2626", fontSize: "13px", marginBottom: "12px" }}>{error}</p>}
            <button onClick={finishWorkout} disabled={saving} style={{ width: "100%", padding: "16px", background: saving ? "#f3f4f6" : "#F28500", color: saving ? "#9ca3af" : "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: "600", cursor: saving ? "not-allowed" : "pointer" }}>
              {saving ? "Saving..." : "Finish workout"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export default function LogWorkoutPage() {
  return <Suspense><LogWorkoutInner /></Suspense>;
}
