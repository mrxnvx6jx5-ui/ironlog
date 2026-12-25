"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card } from "@/components/ds";
import { eyebrow, muted, sectionEyebrow } from "@/components/ds/text";
import { EMPTY_MALVERN_FC, MALVERN_FC_SESSION_ID, type MalvernFcContent } from "@/lib/malvern-fc";

/**
 * Malvern FC — the weekly brief every signed-in athlete sees the same copy
 * of. This page is the read-only overview (notes, station descriptions,
 * changeover timing); logging it goes through the REAL shared session at
 * MALVERN_FC_SESSION_ID via the normal /log flow — same timers, same
 * history — see lib/malvern-fc.ts. Published weekly by Hamish, often by
 * asking Claude Code to push it (scripts/publish-malvern-fc.ts) rather than
 * typing it into the admin editor by hand.
 */
export default function MalvernFcPage() {
  const router = useRouter();
  const [data, setData] = useState<MalvernFcContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/malvern-fc")
      .then(async (res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setError(d.error || "Could not load Malvern FC.");
          return null;
        }
        return res.json();
      })
      .then((d) => { if (d) setData(d); setLoading(false); })
      .catch(() => { setError("Could not load Malvern FC."); setLoading(false); });
  }, [router]);

  const content = data ?? EMPTY_MALVERN_FC;
  const updatedLabel = content.updatedAt
    ? new Date(content.updatedAt).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "short" })
    : null;

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        <div style={{ ...eyebrow, marginTop: "var(--space-3)" }}>MALVERN FC · TUESDAY EVENING</div>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: 700, color: "var(--color-text-primary)", margin: "var(--space-1) 0 0" }}>
          {content.weekLabel || "This week"}
        </h1>
        {updatedLabel && <div style={{ ...eyebrow, marginTop: "6px" }}>PUBLISHED {updatedLabel.toUpperCase()}</div>}

        {!loading && !error && content.sections.length > 0 && (
          <Button
            variant="primary"
            size="sm"
            style={{ marginTop: "var(--space-3)" }}
            onClick={() => router.push(`/log?sessionId=${MALVERN_FC_SESSION_ID}`)}
          >
            Start logging
          </Button>
        )}

        {loading ? (
          <p style={{ ...muted, marginTop: "var(--space-3)" }}>Loading…</p>
        ) : error ? (
          <Card style={{ marginTop: "var(--space-3)" }}>
            <p style={muted}>{error}</p>
          </Card>
        ) : content.sections.length === 0 ? (
          <Card style={{ marginTop: "var(--space-3)" }}>
            <p style={muted}>
              Nothing published yet for Malvern FC — check back closer to Tuesday.
            </p>
          </Card>
        ) : (
          <>
            {content.notes && (
              <Card style={{ marginTop: "var(--space-3)" }}>
                <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", lineHeight: 1.6, margin: 0 }}>
                  {content.notes}
                </p>
              </Card>
            )}
            {content.sections.map((section, i) => (
              <div key={`${section.name}-${i}`} style={{ marginTop: "var(--space-4)" }}>
                <div style={sectionEyebrow}>{section.name.toUpperCase()}</div>
                {section.exercises.length === 0 ? (
                  <Card tone="surface" padding="var(--space-3)">
                    <p style={muted}>Nothing listed for this part yet.</p>
                  </Card>
                ) : (
                  section.exercises.map((ex, j) => (
                    <Card key={`${ex.name}-${j}`} tone="surface" padding="var(--space-3)" style={{ marginBottom: "var(--space-2)" }}>
                      <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-primary)" }}>{ex.name}</div>
                      {(ex.sets || ex.reps) && (
                        <div style={{ ...eyebrow, marginTop: "2px" }}>
                          {[ex.sets && `${ex.sets} SETS`, ex.reps && ex.reps.toUpperCase()].filter(Boolean).join(" · ")}
                        </div>
                      )}
                      {ex.notes && <p style={{ ...muted, marginTop: "var(--space-1)" }}>{ex.notes}</p>}
                    </Card>
                  ))
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
