"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import WeekFocusBadge from "@/components/app/WeekFocusBadge";
import { activeWeekFocus } from "@/lib/programs/week-focus";
import { isMalvernFcDay, MALVERN_FC_SESSION_ID } from "@/lib/malvern-fc";
import { eyebrow, muted } from "@/components/ds/text";
import { dateKey } from "@/lib/programs/schedule";

type Scheduled = {
  id: string; date: string; sessionId: string; sessionName: string;
  programName: string | null; completed: boolean;
  week: number | null; totalWeeks: number | null;
  focus: string | null; focusDetail: string | null;
  workoutLogId: string | null;
};
type PickSession = { id: string; name: string; programName: string };
type ProgramApi = { id: string; name: string; isActive: boolean; isArchived: boolean; sessions: { id: string; name: string }[] };

const DAYNAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function startOfWeek(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (x.getDay() + 6) % 7; // days since Monday
  x.setDate(x.getDate() - diff);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export default function CalendarPage() {
  const router = useRouter();
  const [scheduled, setScheduled] = useState<Scheduled[]>([]);
  const [sessions, setSessions] = useState<PickSession[]>([]);
  const [hasProgram, setHasProgram] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const today = useMemo(() => new Date(), []);
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(new Date()));
  const [addingDate, setAddingDate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // The picker needs program and session names, nothing else — `shape=summary`
    // keeps every exercise in every program off the wire.
    const [schedRes, progRes] = await Promise.all([
      fetch(`/api/schedule?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`),
      fetch("/api/programs?shape=summary"),
    ]);
    if (schedRes.status === 401 || progRes.status === 401) { router.push("/login"); return; }
    const schedData = await schedRes.json().catch(() => ({}));
    const progData = await progRes.json().catch(() => []);
    setScheduled(schedData.scheduled ?? []);
    const live: ProgramApi[] = (Array.isArray(progData) ? progData : []).filter((p: ProgramApi) => !p.isArchived);
    const picks: PickSession[] = live
      .flatMap((p: ProgramApi) => (p.sessions ?? []).map((s) => ({ id: s.id, name: s.name, programName: p.name })));
    setSessions(picks);
    setHasProgram(live.length > 0);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  const byDate = useMemo(() => {
    const m = new Map<string, Scheduled[]>();
    for (const s of scheduled) {
      const arr = m.get(s.date) ?? [];
      arr.push(s);
      m.set(s.date, arr);
    }
    return m;
  }, [scheduled]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const todayKey = dateKey(today);

  const upNext = useMemo(() => {
    return [...scheduled]
      .filter((s) => s.date >= todayKey && !s.completed)
      .sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null;
  }, [scheduled, todayKey]);

  async function addSession(sessionId: string, date: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/schedule", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, date }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not schedule session.");
      setBusy(false);
      return;
    }
    setAddingDate(null);
    setBusy(false);
    await load();
  }

  // Move a scheduled session to an adjacent day, clamped inside the shown week.
  async function moveSession(s: Scheduled, delta: -1 | 1) {
    const cur = new Date(s.date + "T00:00:00");
    const target = addDays(cur, delta);
    const minKey = dateKey(weekStart);
    const maxKey = dateKey(addDays(weekStart, 6));
    const targetKey = dateKey(target);
    if (targetKey < minKey || targetKey > maxKey) return;

    setBusy(true);
    setError(null);
    const res = await fetch("/api/schedule", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, date: targetKey }),
    });
    setBusy(false);
    if (res.ok) {
      setScheduled((prev) => prev.map((x) => (x.id === s.id ? { ...x, date: targetKey } : x)));
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not move session.");
    }
  }

  /**
   * Take a session off the calendar — one already on the program's default
   * schedule, or one pulled in through "Add" on a day. Both are the same
   * ScheduledSession row, so one action covers either case. This only
   * unschedules the day; it never touches the session itself or, for a
   * completed one, the workout already logged against it.
   */
  async function removeSession(s: Scheduled) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/schedule", {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id }),
    });
    setBusy(false);
    if (res.ok) {
      setScheduled((prev) => prev.filter((x) => x.id !== s.id));
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not remove this session.");
    }
  }

  const weekLabel = `${days[0].toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${days[6].toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  const thisWeekStart = startOfWeek(today);
  const isThisWeek = dateKey(weekStart) === dateKey(thisWeekStart);
  const isNextWeek = dateKey(weekStart) === dateKey(addDays(thisWeekStart, 7));

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />

      <div style={{ maxWidth: "760px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        {/* #9: "New program" used to be AppHeader's one visible action. It's
            an occasional task, so it sits here as a secondary link instead —
            also on /more, per docs/ui-refactor.md's design decision. */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "var(--space-2)" }}>
          <Button variant="ghost" size="sm" onClick={() => router.push("/generate")}>New program</Button>
        </div>

        {error && <Notice tone="danger">{error}</Notice>}

        {loading ? (
          <p style={muted}>Loading…</p>
        ) : (
          <>
            {/* A notice, not a takeover — Malvern FC's Tuesday slot below is
                the same for everyone whether or not they have a personal
                program, so a program-less user still gets a week grid to
                see it on rather than this screen replacing it entirely. */}
            {!hasProgram && (
              <Card padding="var(--space-3)" style={{ marginBottom: "12px" }}>
                <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "12px" }}>You don&apos;t have any programs yet. Create one to start planning your week.</p>
                <Button variant="primary" size="sm" onClick={() => router.push("/programs/manage")}>Manage programs</Button>
              </Card>
            )}
            {upNext && (
              <Card padding="var(--space-3)" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-3)", marginBottom: "12px" }}>
                <div>
                  <div style={eyebrow}>UP NEXT</div>
                  <div style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-primary)", marginTop: "var(--space-1)" }}>
                    {upNext.sessionName}
                    <span style={{ color: "var(--color-text-muted)", fontWeight: 400 }}> · {new Date(upNext.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span>
                  </div>
                </div>
                <Button variant="primary" size="sm" onClick={() => router.push(`/log?sessionId=${upNext.sessionId}`)}>Start</Button>
              </Card>
            )}

            {/* Week nav */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "var(--space-2) 0 14px" }}>
              <Button variant="ghost" size="sm" onClick={() => setWeekStart((w) => addDays(w, -7))}>← Prev</Button>
              <div style={{ textAlign: "center" }}>
                <strong style={{ fontFamily: "var(--font-display)", fontSize: "22px", fontWeight: 700, color: "var(--color-text-primary)" }}>{isThisWeek ? "This week" : isNextWeek ? "Next week" : weekLabel}</strong>
                <div style={eyebrow}>{weekLabel.toUpperCase()}</div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setWeekStart((w) => addDays(w, 7))}>Next →</Button>
            </div>
            <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
              <Button variant={isThisWeek ? "primary" : "outline"} size="sm" onClick={() => setWeekStart(startOfWeek(today))}>This week</Button>
              <Button variant={isNextWeek ? "primary" : "outline"} size="sm" onClick={() => setWeekStart(addDays(thisWeekStart, 7))}>Next week</Button>
              {scheduled.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  href="/api/schedule/ics"
                  download
                  title="Download every scheduled session as one calendar file and import it into Apple, Google or Outlook"
                  style={{ marginLeft: "auto", whiteSpace: "nowrap" }}
                >
                  Download calendar
                </Button>
              )}
            </div>

            {/* One chip per program, for the week this view is actually in —
                a Mon–Sun view straddles two program weeks often enough that
                labelling both put next week's instruction on screen. */}
            {(() => {
              const inView = days.flatMap((d) => byDate.get(dateKey(d)) ?? []);
              const focuses = activeWeekFocus(inView);
              if (focuses.length === 0) return null;
              return (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "var(--space-3)" }}>
                  {focuses.map((s) => (
                    <WeekFocusBadge
                      key={s.id}
                      variant="chip"
                      week={s.week}
                      totalWeeks={s.totalWeeks}
                      focus={s.focus}
                    />
                  ))}
                </div>
              );
            })()}

            {/* Week grid */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "var(--space-2)" }}>
              {days.map((d, i) => {
                const k = dateKey(d);
                const items = byDate.get(k) ?? [];
                const isToday = k === todayKey;
                return (
                  <Card key={k} padding="var(--space-3)" style={{ border: isToday ? "1.5px solid var(--color-brand-primary)" : "var(--border-hairline)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: items.length || addingDate === k || isMalvernFcDay(d) ? "var(--gap-inline)" : 0 }}>
                      <div style={{ fontSize: "var(--text-label-size)", fontWeight: 600, color: isToday ? "var(--color-brand-primary)" : "var(--color-text-primary)" }}>
                        {DAYNAMES[i]} {d.getDate()}/{d.getMonth() + 1}{isToday ? " · Today" : ""}
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setAddingDate(addingDate === k ? null : k)}>{addingDate === k ? "Cancel" : "Add"}</Button>
                    </div>

                    {items.map((s) => (
                      <div key={s.id} style={{ background: "var(--color-bg-surface)", borderRadius: "var(--radius-sm)", padding: "var(--space-2) var(--gap-inline)", marginBottom: "6px", opacity: s.completed ? 0.72 : 1 }}>
                        {s.completed ? (
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span style={{ fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-secondary)", textDecoration: "line-through" }}>{s.sessionName}</span>
                              <Tag tone="success" size="sm">Done</Tag>
                            </div>
                            {s.programName && <div style={eyebrow}>{s.programName}</div>}
                          </div>
                        ) : (
                          <button type="button" onClick={() => router.push(`/log?sessionId=${s.sessionId}`)} style={{ display: "block", width: "100%", background: "transparent", border: "none", textAlign: "left", cursor: "pointer", padding: 0, minWidth: 0 }}>
                            <div style={{ fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-primary)" }}>{s.sessionName}</div>
                            {s.programName && <div style={eyebrow}>{s.programName}</div>}
                          </button>
                        )}
                        {/* Mono labels rather than glyphs — this brand has no icon
                            set. Own row, wrapping: up to six of these (Summary,
                            Redo, Cal, move up/down, Remove) no longer fit a single
                            48px-minimum row next to the session name, so they sit
                            below it instead and wrap onto a second line rather
                            than being squeezed down to the old 26px/28px size. */}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
                          {s.completed && s.workoutLogId && (
                            <MiniBtn onClick={() => router.push(`/workouts/${s.workoutLogId}`)} title="View what you did">SUMMARY</MiniBtn>
                          )}
                          {s.completed && <MiniBtn onClick={() => router.push(`/log?sessionId=${s.sessionId}`)} title="Redo this session">REDO</MiniBtn>}
                          <MiniBtn as="a" href={`/api/schedule/${s.id}/ics`} download title="Add this session to your calendar">CAL</MiniBtn>
                          <MiniBtn onClick={() => moveSession(s, -1)} disabled={busy || i === 0} title="Move to previous day" aria-label="Move to previous day">↑</MiniBtn>
                          <MiniBtn onClick={() => moveSession(s, 1)} disabled={busy || i === 6} title="Move to next day" aria-label="Move to next day">↓</MiniBtn>
                          {/* Takes the day off the calendar — the program and
                              (for a completed one) its logged workout are
                              untouched, so this is always safe to undo by
                              adding the session back. */}
                          <MiniBtn
                            onClick={() => removeSession(s)}
                            disabled={busy}
                            title={s.completed ? "Remove from calendar (your logged workout stays in history)" : "Remove from calendar"}
                            aria-label={`Remove ${s.sessionName} from calendar`}
                            style={{ color: "var(--color-status-danger)", borderColor: "var(--color-status-danger)" }}
                          >
                            ✕
                          </MiniBtn>
                        </div>
                      </div>
                    ))}

                    {/* Fixed weekly slot, not a ScheduledSession — same for
                        every user, so it's computed from the day of week
                        rather than joined off anything per-user. No
                        move/remove (it's not this user's to take off the
                        calendar), but Start IS real: it logs against the
                        one shared Session every athlete can log against
                        (Program.isShared) — same /log flow, same timers,
                        same history as any personal session. */}
                    {isMalvernFcDay(d) && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--color-bg-surface)", borderRadius: "var(--radius-sm)", padding: "var(--space-2) var(--gap-inline)", marginBottom: "6px", gap: "var(--space-2)" }}>
                        <button type="button" onClick={() => router.push("/malvern-fc")} style={{ background: "transparent", border: "none", textAlign: "left", cursor: "pointer", padding: 0, minWidth: 0 }}>
                          <div style={{ fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-primary)" }}>Malvern FC</div>
                          <div style={eyebrow}>EVENING</div>
                        </button>
                        <div style={{ display: "flex", gap: "var(--space-2)", flexShrink: 0 }}>
                          <MiniBtn onClick={() => router.push("/malvern-fc")} title="See this week's session">VIEW</MiniBtn>
                          <MiniBtn onClick={() => router.push(`/log?sessionId=${MALVERN_FC_SESSION_ID}`)} title="Log this session">START</MiniBtn>
                        </div>
                      </div>
                    )}

                    {addingDate === k && (
                      <div style={{ borderTop: "var(--border-hairline)", paddingTop: "var(--space-2)", marginTop: "var(--space-1)" }}>
                        <div style={{ ...eyebrow, marginBottom: "var(--space-2)" }}>ADD A SESSION</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                          {sessions.map((s) => (
                            <button key={s.id} type="button" onClick={() => addSession(s.id, k)} disabled={busy} style={{ background: "transparent", border: "none", padding: 0, cursor: busy ? "not-allowed" : "pointer" }}>
                              <Tag tone="neutral" size="sm">{s.name} · {s.programName}</Tag>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Compact mono action used inside a scheduled-session row.
 *
 * Used to be 26px tall with a 28px minimum width — the same touch-target
 * violation as the original set-row problems (#3/#4), just recurring here.
 * Mono micro (10px) also sat under the "nothing below 12px" floor. Both are
 * fixed on the shared base so every call site (the day's own session rows,
 * and the Malvern FC row) gets it at once.
 */
function MiniBtn({
  as,
  children,
  disabled,
  style,
  ...rest
}: {
  as?: "a";
  children: React.ReactNode;
  disabled?: boolean;
} & React.AnchorHTMLAttributes<HTMLAnchorElement> &
  React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const base: React.CSSProperties = {
    background: "var(--color-bg-page)",
    border: "1px solid var(--color-border-strong)",
    borderRadius: "6px",
    color: disabled ? "var(--color-border-strong)" : "var(--color-text-secondary)",
    fontFamily: "var(--font-mono)",
    fontSize: "var(--text-eyebrow-size)",
    letterSpacing: "var(--text-meta-tracking)",
    minWidth: "48px",
    height: "48px",
    padding: "0 10px",
    lineHeight: 1,
    cursor: disabled ? "not-allowed" : "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    textDecoration: "none",
    transition: "var(--transition-colors)",
    ...style,
  };
  if (as === "a") {
    return <a style={base} {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>{children}</a>;
  }
  return <button type="button" disabled={disabled} style={base} {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}>{children}</button>;
}

