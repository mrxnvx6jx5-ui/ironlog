"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import { eyebrow, muted, sectionEyebrow } from "@/components/ds/text";
import Stat from "@/components/app/Stat";
import AdherenceChart from "@/components/app/AdherenceChart";
import { hasLoadTarget } from "@/lib/progress/adherence";
import type { AdherencePoint, AdherenceSummary, Prescription } from "@/lib/progress/adherence";

type ComingWeek = { week: number; load: number | null; note: string; focus: string | null };

type Payload = {
  name: string;
  prescriptions: Prescription[];
  series: AdherencePoint[];
  summary: AdherenceSummary;
  coming: ComingWeek[];
};

export default function ProgrammingDetailPage() {
  const router = useRouter();
  const params = useParams();
  const name = decodeURIComponent(String(params.name ?? ""));

  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
    fetch(`/api/programming/${encodeURIComponent(name)}?tz=${tz}`)
      .then((res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        return res.json();
      })
      .then((d) => { if (d?.name) setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, [router, name]);

  const s = data?.summary;
  const loaded = hasLoadTarget(data?.series ?? []);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        <Button variant="outline" size="sm" onClick={() => router.push("/programming")}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>
          {name}
        </h1>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        {loading ? (
          <p style={muted}>Loading…</p>
        ) : !data || data.prescriptions.length === 0 ? (
          <Card>
            <p style={muted}>
              {name} isn&rsquo;t programmed in any live block. It may have been logged as freestyle
              work, or belong to a program that has since been archived.
            </p>
          </Card>
        ) : (
          <>
            {/* Headline adherence */}
            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-4)" }}>
              {loaded ? (
                <>
                  <Stat
                    boxed label="Load achieved"
                    value={s?.loadAdherencePct == null ? "—" : `${s.loadAdherencePct}%`}
                  />
                  <Stat
                    boxed label="Latest vs target"
                    value={
                      s?.latestProgrammedLoad == null
                        ? "—"
                        : `${s.latestCompletedLoad ?? 0}/${s.latestProgrammedLoad}kg`
                    }
                  />
                </>
              ) : (
                <Stat boxed label="Adherence" value={s?.adherencePct == null ? "—" : `${s.adherencePct}%`} />
              )}
              <Stat boxed label="Sets done" value={`${s?.completedSets ?? 0}/${s?.programmedSets ?? 0}`} />
              <Stat boxed label="Sessions done" value={`${s?.sessionsTrained ?? 0}/${s?.sessionsPlanned ?? 0}`} />
              {(s?.sessionsUpcoming ?? 0) > 0 && (
                <Stat boxed label="Still to come" value={String(s?.sessionsUpcoming ?? 0)} />
              )}
            </div>

            {/* The comparison */}
            <Card>
              <div style={{ ...sectionEyebrow, marginBottom: "var(--space-3)" }}>
                {loaded ? "PROGRAMMED VS LIFTED" : "PROGRAMMED VS COMPLETED"}
              </div>
              <AdherenceChart points={data.series} />
            </Card>

            {/* What is coming */}
            {(data.coming?.length ?? 0) > 0 && (
              <>
                <div style={{ ...sectionEyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>COMING WEEKS</div>
                <Card>
                  <div style={{ display: "grid", gap: "var(--space-1)" }}>
                    {data.coming.map((w, i) => (
                      <div
                        key={w.week}
                        style={{
                          display: "flex", alignItems: "baseline", gap: "var(--space-2)",
                          flexWrap: "wrap",
                          padding: "var(--space-2) 0",
                          borderTop: i === 0 ? "none" : "var(--border-hairline)",
                        }}
                      >
                        <span style={{ ...eyebrow, minWidth: "52px" }}>WK {w.week}</span>
                        <span
                          style={{
                            fontFamily: "var(--font-display)", fontSize: "20px", fontWeight: 700,
                            fontVariantNumeric: "tabular-nums", color: "var(--color-text-primary)",
                            minWidth: "78px",
                          }}
                        >
                          {w.load !== null ? `${w.load}kg` : "BW"}
                        </span>
                        {w.focus && <Tag tone={w.focus === "Deload" ? "eucalypt" : "neutral"} size="sm">{w.focus}</Tag>}
                        <span style={{ ...muted, flex: "1 1 140px" }}>{w.note}</span>
                      </div>
                    ))}
                  </div>
                  <p style={{ ...muted, marginTop: "var(--space-2)" }}>
                    Read from the block&rsquo;s progression plan. &ldquo;BW&rdquo; is bodyweight —
                    that lift progresses by reps rather than load.
                  </p>
                </Card>
              </>
            )}

            {/* What is actually prescribed */}
            <div style={{ ...sectionEyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>THE PROGRAMMING</div>
            {data.prescriptions.map((p, i) => (
              <Card key={`${p.sessionId}-${i}`} style={{ marginBottom: "var(--space-2)" }}>
                <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-primary)" }}>
                  {p.sessionName}
                </div>
                {p.programName && <div style={{ ...eyebrow, marginTop: "2px" }}>{p.programName.toUpperCase()}</div>}
                <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", marginTop: "var(--space-2)" }}>
                  <Stat label="Sets" value={String(p.sets)} />
                  <Stat label="Reps" value={p.reps || "—"} />
                  <Stat label="Load" value={p.loadTarget ? `${p.loadTarget}kg` : "—"} />
                  <Stat label="Rest" value={p.restSeconds ? `${p.restSeconds}s` : "—"} />
                </div>
              </Card>
            ))}

            {data.series.length > 0 && (
              <p style={{ ...muted, marginTop: "var(--space-3)" }}>
                Each bar is one scheduled session.{" "}
                {loaded
                  ? "Height is the working load — the solid part is the heaviest set actually lifted, the gap above it is the shortfall against the prescribed weight."
                  : "This exercise has no prescribed weight, so the bars count working sets instead."}{" "}
                Sessions still ahead are shown as a dashed outline and don&rsquo;t count against adherence.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
