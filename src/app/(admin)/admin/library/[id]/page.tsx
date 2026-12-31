"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Notice from "@/components/app/Notice";
import LibraryExerciseForm, { type LibraryExercise } from "@/components/app/admin/LibraryExerciseForm";
import AdminHeader from "@/components/app/admin/AdminHeader";

export default function EditExercisePage() {
  const router = useRouter();
  const params = useParams();
  const id = String(params.id ?? "");
  const [exercise, setExercise] = useState<LibraryExercise | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/admin/library/${encodeURIComponent(id)}`)
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setError(d.error || "Could not load this exercise.");
          return null;
        }
        return res.json();
      })
      .then((data) => { if (data) setExercise(data); setLoading(false); })
      .catch(() => { setError("Could not load this exercise."); setLoading(false); });
  }, [id]);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AdminHeader />
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)", marginBottom: "var(--gap-section)", wordBreak: "break-word" }}>
          {exercise?.name ?? "Edit exercise"}
        </h1>

        {error && <Notice tone="danger">{error}</Notice>}

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading…</p>
        ) : exercise ? (
          <LibraryExerciseForm
            mode="edit"
            exercise={exercise}
            onSaved={() => router.push("/admin/library")}
          />
        ) : null}
      </div>
    </div>
  );
}
