"use client";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";

type Exercise = {
  id: string;
  name: string;
  sets: number;
  reps: string;
  loadTarget: number | null;
};

type Session = {
  id: string;
  name: string;
  exercises: Exercise[];
};

type SetEntry = {
  reps: string;
  load: string;
  done: boolean;
};
function LogWorkoutInner() {
  const params = useSearchParams();
  const router = useRouter();
  const sessionId = params.get("sessionId");
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [sets, setSets] = useState<Record<string, SetEntry[]>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      router.push("/programs");
      return;
    }
    fetch(`/api/sessions/${sessionId}`)
      .then((res) => {
        if (!res.ok) { router.push("/programs"); return null; }
        return res.json();
      })
      .then((data) => {
        if (!data) return;
        setSession(data);
        const initial: Record<string, SetEntry[]> = {};
        data.exercises.forEach((ex: Exercise) => {
          initial[ex.id] = Array.from({ length: ex.sets }, () => ({
            reps: ex.reps.split("-")[0],
            load: ex.loadTarget?.toString() || "",
            done: false,
          }));
        });
        setSets(initial);
        setLoading(false);
      });
  }, [sessionId]);

  function updateSet(exId: string, i: number, field: "reps" | "load", val: string) {
    setSets((prev) => ({
      ...prev,
      [exId]: prev[exId].map((s, j) => (j === i ? { ...s, [field]: val } : s)),
    }));
  }

  function toggleSet(exId: string, i: number) {
    setSets((prev) => ({
      ...prev,
      [exId]: prev[exId].map((s, j) => (j === i ? { ...s, done: !s.done } : s)),
    }));
  }

  async function finishWorkout() {
    if (!session) return;
    setSaving(true);
    setError(null);
    const allSets = session.exercises.flatMap((ex) =>
      (sets[ex.id] || [])
        .filter((s) => s.done)
        .map((s, idx) => ({
          exerciseId: ex.id,
          setNumber: idx + 1,
          reps: parseInt(s.reps) || 0,
          load: parseFloat(s.load) || 0,
        }))
    );
    const res = await fetch("/api/sessions/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.id, sets: allSets }),
    });
    if (res.ok) {
      router.push("/programs");
    } else {
      const d = await res.json();
      setError(d.error || "Failed to save workout");
      setSaving(false);
    }
  }
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", background: "#0f0f0f", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ color: "#666" }}>Loading...</p>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#0f0f0f", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#1a1a1a", borderBottom: "1px solid #2e2e2e", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/programs")} style={{ background: "transparent", border: "1px solid #3a3a3a", borderRadius: "6px", color: "#999", fontSize: "12px", padding: "6px 12px", cursor: "pointer" }}>← Back</button>
        <h1 style={{ color: "#f0f0f0", fontSize: "16px", fontWeight: "500" }}>{session?.name}</h1>
      </div>
      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto" }}>
        {session?.exercises.map((ex) => (
          <div key={ex.id} style={{ background: "#1a1a1a", border: "1px solid #2e2e2e", borderRadius: "8px", padding: "16px", marginBottom: "12px" }}>
            <h3 style={{ color: "#f0f0f0", fontSize: "14px", fontWeight: "500", marginBottom: "12px" }}>{ex.name}</h3>
            <div style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px", gap: "6px", marginBottom: "6px" }}>
              <div style={{ color: "#444", fontSize: "10px", textAlign: "center" }}>SET</div>
              <div style={{ color: "#444", fontSize: "10px", textAlign: "center" }}>REPS</div>
              <div style={{ color: "#444", fontSize: "10px", textAlign: "center" }}>KG</div>
              <div></div>
            </div>
            {(sets[ex.id] || []).map((set, idx) => (
              <div key={idx} style={{ display: "grid", gridTemplateColumns: "32px 1fr 1fr 40px", gap: "6px", marginBottom: "6px", alignItems: "center" }}>
                <div style={{ color: set.done ? "#e8ff47" : "#555", fontSize: "13px", textAlign: "center", fontWeight: "500" }}>{idx + 1}</div>
                <input
                  value={set.reps}
                  onChange={(e) => updateSet(ex.id, idx, "reps", e.target.value)}
                  style={{ background: "#0f0f0f", border: "1px solid #3a3a3a", borderRadius: "6px", color: "#f0f0f0", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }}
                />
                <input
                  value={set.load}
                  onChange={(e) => updateSet(ex.id, idx, "load", e.target.value)}
                  placeholder="0"
                  style={{ background: "#0f0f0f", border: "1px solid #3a3a3a", borderRadius: "6px", color: "#f0f0f0", fontSize: "14px", padding: "8px 10px", outline: "none", width: "100%", textAlign: "center", opacity: set.done ? 0.5 : 1 }}
                />
                <button
                  onClick={() => toggleSet(ex.id, idx)}
                  style={{ background: set.done ? "#e8ff47" : "transparent", border: `1px solid ${set.done ? "#e8ff47" : "#3a3a3a"}`, borderRadius: "6px", width: "36px", height: "36px", cursor: "pointer", fontSize: "14px" }}
                >
                  {set.done ? "✓" : ""}
                </button>
              </div>
            ))}
          </div>
        ))}
        {error && <p style={{ color: "#ff5555", fontSize: "13px", marginBottom: "12px" }}>{error}</p>}
        <button
          onClick={finishWorkout}
          disabled={saving}
          style={{ width: "100%", padding: "16px", background: saving ? "#555" : "#e8ff47", color: "#000", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: "600", cursor: saving ? "not-allowed" : "pointer" }}
        >
          {saving ? "Saving..." : "Finish workout"}
        </button>
      </div>
    </div>
  );
}

export default function LogWorkoutPage() {
  return <Suspense><LogWorkoutInner /></Suspense>;
}