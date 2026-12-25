"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import { eyebrow, muted } from "@/components/ds/text";
import WeekFocusBadge from "@/components/app/WeekFocusBadge";
import { isMalvernFcDay, MALVERN_FC_SESSION_ID } from "@/lib/malvern-fc";
import { dateKey } from "@/lib/programs/schedule";

type Scheduled = {
  id: string; date: string; sessionId: string; sessionName: string;
  programName: string | null; completed: boolean;
  week: number | null; totalWeeks: number | null;
  focus: string | null; focusDetail: string | null;
  workoutLogId: string | null;
};

type ProgramBreakRow = {
  id: string; programId: string; programName: string | null;
  startDate: string; endDate: string; reason: string | null; resumesOn: string;
};

/** "YYYY-MM-DD" -> "3 Jan", built from the parts rather than `new Date(key)`
 *  (which parses a bare date as UTC midnight — a day early west of Greenwich). */
function formatShortDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

// Curated recovery ideas for days with nothing scheduled. A rotating slice keeps
// it feeling fresh without needing a generation call.
const RECOVERY_TASKS = [
  "10-minute full-body mobility flow",
  "20–30 minute easy walk or light cardio",
  "Foam-roll quads, glutes and upper back",
  "5 minutes of slow breathing or a short meditation",
  "Gentle hip and hamstring stretching",
  "Shoulder and thoracic-spine mobility drills",
  "Prioritise hydration and a protein-rich meal",
  "Wind down early — sleep is where you adapt",
];

export default function TodayPage() {
  const router = useRouter();
  const [scheduled, setScheduled] = useState<Scheduled[]>([]);
  const [breaks, setBreaks] = useState<ProgramBreakRow[]>([]);
  const [loading, setLoading] = useState(true);

  const today = useMemo(() => new Date(), []);
  const todayKey = dateKey(today);

  const load = useCallback(async () => {
    // Only today's rows. The week number still comes back right — the window is
    // applied to the response, after the whole block has been read (see
    // /api/schedule) — but the block's other days, each carrying its own
    // progression detail, stay on the server. `breaks` is never windowed —
    // it's every live program's breaks regardless of the day asked for.
    const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const res = await fetch(`/api/schedule?tz=${tz}&from=${todayKey}&to=${todayKey}`);
    if (res.status === 401) { router.push("/login"); return; }
    const data = await res.json().catch(() => ({}));
    setScheduled(data.scheduled ?? []);
    setBreaks(data.breaks ?? []);
    setLoading(false);
  }, [router, todayKey]);

  useEffect(() => { load(); }, [load]);

  const todaysSessions = useMemo(
    () => scheduled.filter((s) => s.date === todayKey),
    [scheduled, todayKey],
  );

  // A break covering today, if any — there is normally at most one, but a
  // multi-program athlete could have two land on the same day.
  const activeBreaks = useMemo(
    () => breaks.filter((b) => b.startDate <= todayKey && b.endDate >= todayKey),
    [breaks, todayKey],
  );

  // A stable daily rotation through the recovery tasks.
  const recoveryToday = useMemo(() => {
    const dayIndex = Math.floor(today.getTime() / 86400000);
    return [0, 1, 2].map((i) => RECOVERY_TASKS[(dayIndex + i) % RECOVERY_TASKS.length]);
  }, [today]);

  const dateLabel = today.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        <div style={eyebrow}>TODAY</div>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)", marginBottom: "var(--gap-section)" }}>{dateLabel}</h1>

        {/* Fixed weekly slot, same for every athlete — shown regardless of
            whether today also has a personal session scheduled. */}
        {isMalvernFcDay(today) && (
          <Card padding="var(--space-3)" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-3)", marginBottom: "12px" }}>
            <div>
              <div style={eyebrow}>THIS EVENING</div>
              <div style={{ fontSize: "16px", fontWeight: 600, color: "var(--color-text-primary)", marginTop: "var(--space-1)" }}>Malvern FC</div>
            </div>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button variant="ghost" size="sm" onClick={() => router.push("/malvern-fc")}>View</Button>
              <Button variant="primary" size="sm" onClick={() => router.push(`/log?sessionId=${MALVERN_FC_SESSION_ID}`)}>Start</Button>
            </div>
          </Card>
        )}

        {loading ? (
          <p style={muted}>Loading…</p>
        ) : todaysSessions.length > 0 ? (
          <>
            {/* One banner for the day. Where two programs collide, each keeps
                its own week count, so they are shown separately rather than
                averaged into something true of neither. */}
            {Array.from(
              new Map(
                todaysSessions
                  .filter((s) => s.focus && s.week !== null)
                  .map((s) => [`${s.programName}|${s.week}|${s.focus}`, s]),
              ).values(),
            ).map((s) => (
              <WeekFocusBadge
                key={s.id}
                variant="banner"
                week={s.week}
                totalWeeks={s.totalWeeks}
                focus={s.focus}
                detail={s.focusDetail}
              />
            ))}
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "12px" }}>
              {todaysSessions.length === 1 ? "You have a session scheduled." : `You have ${todaysSessions.length} sessions scheduled.`}
            </p>
            {todaysSessions.map((s) => (
              <Card
                key={s.id}
                padding="var(--space-3)"
                style={{ marginBottom: "12px", opacity: s.completed ? 0.72 : 1 }}
              >
                {/* #10: name used to share a row with "Add to calendar" and
                    "Start", neither of which would shrink — a long name got
                    squeezed and Start never stood out. The name now gets the
                    full card width, and Start (or Summary, once done) is the
                    dominant action on its own line below it, per
                    docs/ui-refactor.md's "Today" design decision. */}
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
                  <div style={{ fontSize: "16px", fontWeight: 600, color: s.completed ? "var(--color-text-secondary)" : "var(--color-text-primary)", textDecoration: s.completed ? "line-through" : "none" }}>{s.sessionName}</div>
                  {s.completed && <Tag tone="success" size="sm">Completed</Tag>}
                </div>
                {s.programName && <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)", marginTop: "var(--space-1)" }}>{s.programName}</div>}

                <div style={{ marginTop: "var(--space-3)" }}>
                  {s.completed ? (
                    <>
                      {/* Primary action once done is reading it back, not doing
                          it again — Redo stays available but steps down. */}
                      {s.workoutLogId && (
                        <Button variant="primary" size="md" fullWidth onClick={() => router.push(`/workouts/${s.workoutLogId}`)}>
                          Summary
                        </Button>
                      )}
                      <div style={{ textAlign: "center", marginTop: "var(--space-2)" }}>
                        <Button variant="ghost" size="sm" onClick={() => router.push(`/log?sessionId=${s.sessionId}`)}>Redo</Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <Button variant="primary" size="md" fullWidth onClick={() => router.push(`/log?sessionId=${s.sessionId}`)}>Start</Button>
                      <div style={{ textAlign: "center", marginTop: "var(--space-2)" }}>
                        <Button
                          variant="ghost"
                          size="sm"
                          href={`/api/schedule/${s.id}/ics`}
                          download
                          title="Add this session to your calendar"
                        >
                          Add to calendar
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </Card>
            ))}
          </>
        ) : activeBreaks.length > 0 ? (
          <Card padding="var(--space-3)">
            {activeBreaks.map((b) => (
              <div key={b.id} style={{ marginBottom: "var(--space-2)" }}>
                <div style={{ fontFamily: "var(--font-display)", fontSize: "22px", fontWeight: 700, color: "var(--color-text-primary)", marginBottom: "6px" }}>
                  On a break{b.reason ? ` — ${b.reason}` : ""}
                </div>
                <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", lineHeight: 1.6 }}>
                  {b.programName ? `${b.programName} resumes` : "Training resumes"} on {formatShortDate(b.resumesOn)}.
                </p>
              </div>
            ))}
            <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
              <Button variant="outline" size="sm" onClick={() => router.push("/programs")}>View program</Button>
            </div>
          </Card>
        ) : (
          <Card padding="var(--space-3)">
            <div style={{ fontFamily: "var(--font-display)", fontSize: "22px", fontWeight: 700, color: "var(--color-text-primary)", marginBottom: "6px" }}>Rest &amp; recovery day</div>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", lineHeight: 1.6, marginBottom: "var(--space-3)" }}>
              Nothing scheduled today. Recovery is when your training actually pays off — try one of these:
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", marginBottom: "18px" }}>
              {recoveryToday.map((t) => (
                <div key={t} style={{ display: "flex", gap: "var(--gap-inline)", alignItems: "center", background: "var(--color-bg-surface)", borderRadius: "var(--radius-sm)", padding: "12px 14px" }}>
                  <span style={{ color: "var(--color-brand-primary)", fontSize: "14px" }}>•</span>
                  <span style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>{t}</span>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button variant="primary" size="sm" onClick={() => router.push("/programs")}>Plan your week</Button>
              <Button variant="outline" size="sm" onClick={() => router.push("/generate")}>New program</Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

