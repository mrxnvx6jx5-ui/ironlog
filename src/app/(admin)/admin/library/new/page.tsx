"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Link } from "@/components/ds";
import LibraryExerciseForm, { type LibraryExercise } from "@/components/app/admin/LibraryExerciseForm";

function NewExerciseForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [existingNames, setExistingNames] = useState<Array<{ name: string; status: LibraryExercise["status"] }>>([]);

  useEffect(() => {
    fetch("/api/admin/library")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setExistingNames((data?.exercises ?? []).map((e: LibraryExercise) => ({ name: e.name, status: e.status }))))
      .catch(() => setExistingNames([]));
  }, []);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "var(--gap-section)", gap: "var(--space-3)" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)" }}>New exercise</h1>
          <Link href="/admin/library" style={{ fontSize: "var(--text-label-size)" }}>Library</Link>
        </div>

        <LibraryExerciseForm
          mode="create"
          initialName={params.get("name") ?? undefined}
          existingNames={existingNames}
          onSaved={() => router.push("/admin/library")}
        />
      </div>
    </div>
  );
}

export default function NewExercisePage() {
  return <Suspense><NewExerciseForm /></Suspense>;
}
