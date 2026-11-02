"use client";

import { useEffect, useRef, useState } from "react";
import { primeAudio, playRestEnd, playRestStart, playRoundEnd } from "@/lib/sound";
import { useWakeLock } from "@/lib/useWakeLock";
import { useCompactLandscape } from "@/lib/useCompactLandscape";
import { Button } from "@/components/ds";
import {
  completedRounds,
  completedSetsInRound,
  idleState,
  nextState,
  normaliseConfig,
  progressFraction,
  remainingSeconds,
  roundGapIsPlainRest,
  startState,
  totalDuration,
  TIMER_DEFAULTS,
  type Phase,
  type TimerConfig,
  type TimerState,
} from "@/lib/workout/interval-timer";

export type { TimerConfig };

/** m:ss, or h:mm:ss once a run passes the hour — totals get long. */
function fmt(s: number): string {
  const total = Math.max(0, Math.round(s));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Ready", work: "WORK", rest: "Rest", roundrest: "Round rest", done: "Done",
};
// Colour carries the phase — this system uses colour where a product would use
// an icon. Moss for go, Eucalypt for the rests, Clay when the clock is stopped.
// Both rests sit in the same blue-green family so "not working" reads at a
// glance, with the longer round gap taking the darker sibling.
const PHASE_COLOR: Record<Phase, string> = {
  idle: "var(--color-text-muted)",
  work: "var(--color-status-success)",
  rest: "var(--color-brand-secondary)",
  roundrest: "var(--color-brand-secondary-hover)",
  done: "var(--color-bg-inverse)",
};
const PAUSED_COLOR = "var(--color-status-danger)";

function transitionSound(from: Phase, to: Phase) {
  if (to === "roundrest" || (from === "work" && to === "done")) { playRoundEnd(); return; }
  if (to === "work") { playRestEnd(); return; }
  if (from === "work" && to === "rest") { playRestStart(); return; }
}

type FieldKey = keyof TimerConfig;
type Field = { key: FieldKey; label: string; min: number; max: number; step: number };

const FIELDS: Field[] = [
  { key: "work", label: "Work (s)", min: 5, max: 3600, step: 5 },
  { key: "rest", label: "Rest (s)", min: 0, max: 3600, step: 5 },
  { key: "sets", label: "Sets/round", min: 1, max: 50, step: 1 },
  { key: "rounds", label: "Rounds", min: 1, max: 50, step: 1 },
  { key: "roundRest", label: "Round rest (s)", min: 0, max: 3600, step: 5 },
];

export default function RoundTimer({ initial, onComplete }: { initial?: Partial<TimerConfig>; onComplete?: () => void }) {
  const [cfg, setCfg] = useState<TimerConfig>(() => normaliseConfig(initial ?? {}));
  const [st, setSt] = useState<TimerState>(idleState);
  const [running, setRunning] = useState(false);
  // Raw text for whichever field is being typed in. Without it, clamping on
  // every keystroke made the fields impossible to clear: backspacing the last
  // digit snapped straight back to the minimum, so changing 30 to 45 meant
  // selecting the number first. The draft is settled on blur.
  const [drafts, setDrafts] = useState<Partial<Record<FieldKey, string>>>({});
  const stRef = useRef(st);
  const cfgRef = useRef(cfg);
  useEffect(() => { stRef.current = st; }, [st]);
  useEffect(() => { cfgRef.current = cfg; }, [cfg]);

  // Don't let the phone sleep while the timer is counting.
  useWakeLock(running);

  /**
   * Phone held sideways.
   *
   * Stacked, this timer is around 560px tall — clock, then progress, then five
   * config fields, then the controls. An iPhone 16 in landscape gives roughly
   * 340px of page, so the Start button sat below the fold and the clock scrolled
   * away the moment you reached for it. Sideways the clock takes the left half
   * and everything you touch takes the right, which fits in one screen with no
   * scrolling and no element smaller than a thumb.
   */
  const compact = useCompactLandscape();

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const s = stRef.current;
      if (s.phase === "idle" || s.phase === "done") return;
      if (s.remaining > 1) { setSt({ ...s, remaining: s.remaining - 1 }); return; }
      const next = nextState(s, cfgRef.current);
      transitionSound(s.phase, next.phase);
      setSt(next);
      if (next.phase === "done") { setRunning(false); onComplete?.(); }
    }, 1000);
    return () => clearInterval(id);
  }, [running, onComplete]);

  /**
   * Start a fresh run, or resume a paused one.
   *
   * These used to be the same path: the button read "Resume" mid-run but called
   * the same code as "Start", throwing away every completed round. Pausing now
   * only stops the tick — the state is left exactly where it was.
   */
  function startOrResume() {
    primeAudio(); // a tap, so this is where audio gets unlocked
    if (st.phase === "idle" || st.phase === "done") {
      playRestEnd();
      setSt(startState(cfg));
    }
    setRunning(true);
  }
  function reset() {
    setRunning(false);
    setDrafts({});
    setSt(idleState());
  }

  const idle = st.phase === "idle" || st.phase === "done";
  const paused = !running && !idle;
  // Config stays editable whenever the clock is stopped, pause included — a
  // work interval set ten seconds too short is worth fixing without throwing
  // away the rounds already banked.
  const editable = !running;
  const panelColor = idle ? "var(--color-bg-surface)" : paused ? PAUSED_COLOR : PHASE_COLOR[st.phase];
  const barColor = idle ? "var(--color-text-muted)" : paused ? PAUSED_COLOR : PHASE_COLOR[st.phase];
  const total = totalDuration(cfg);
  // Before the first start the whole session is still ahead; after it finishes
  // nothing is.
  const left = st.phase === "idle" ? total : remainingSeconds(st, cfg);
  const pct = Math.round(progressFraction(st, cfg) * 100);
  const completed = completedRounds(st, cfg);
  const completedSets = completedSetsInRound(st, cfg);
  const phaseLabel = paused
    ? "PAUSED"
    : (st.phase === "roundrest" && roundGapIsPlainRest(cfg) ? "Rest" : PHASE_LABEL[st.phase]).toUpperCase();

  function commit(key: FieldKey, raw: string, { clamp }: { clamp: boolean }) {
    const field = FIELDS.find((f) => f.key === key)!;
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n)) return;
    const rounded = Math.round(n);
    // Mid-type only the ceiling is enforced. Pulling a half-typed "4" up to a
    // minimum of 5 is exactly what made these fields fight the user; the floor
    // is applied on blur, once they have finished typing.
    if (!clamp) {
      if (rounded < field.min) return;
      setCfg((c) => ({ ...c, [key]: Math.min(field.max, rounded) }));
      return;
    }
    setCfg((c) => ({ ...c, [key]: Math.max(field.min, Math.min(field.max, rounded)) }));
  }

  function nudge(key: FieldKey, delta: number) {
    const field = FIELDS.find((f) => f.key === key)!;
    setDrafts((d) => ({ ...d, [key]: undefined }));
    setCfg((c) => ({ ...c, [key]: Math.max(field.min, Math.min(field.max, c[key] + delta)) }));
  }

  const stepButton = (label: string, title: string, onClick: () => void, disabled: boolean) => (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={title} title={title}
      style={{
        flex: compact ? "0 0 32px" : "0 0 36px", height: compact ? "34px" : "40px", border: "var(--border-default)", borderRadius: "var(--radius-sm)",
        background: disabled ? "var(--color-bg-sunken)" : "var(--color-bg-page)",
        color: disabled ? "var(--color-text-muted)" : "var(--color-text-secondary)",
        fontFamily: "var(--font-mono)", fontSize: "16px", lineHeight: 1,
        cursor: disabled ? "default" : "pointer", transition: "var(--transition-colors)", padding: 0,
      }}>{label}</button>
  );

  const numField = ({ key, label, min, max, step }: Field) => (
    <div key={key}>
      <label htmlFor={`timer-${key}`} style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)", marginBottom: compact ? "2px" : "var(--space-1)" }}>{label}</label>
      <div style={{ display: "flex", gap: "var(--space-1)" }}>
        {stepButton("−", `Decrease ${label}`, () => nudge(key, -step), !editable || cfg[key] <= min)}
        <input id={`timer-${key}`} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off"
          value={drafts[key] ?? String(cfg[key])} disabled={!editable}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            // Strip anything that isn't a digit rather than rejecting the
            // keystroke, so an empty field is a legal thing to be in.
            const raw = e.target.value.replace(/[^0-9]/g, "");
            setDrafts((d) => ({ ...d, [key]: raw }));
            commit(key, raw, { clamp: false });
          }}
          onBlur={(e) => {
            commit(key, e.target.value, { clamp: true });
            setDrafts((d) => ({ ...d, [key]: undefined }));
          }}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          style={{ flex: "1 1 auto", minWidth: 0, padding: compact ? "7px 8px" : "10px 12px", textAlign: "center", border: "var(--border-default)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-mono)", fontSize: "15px", color: "var(--color-text-primary)", boxSizing: "border-box", background: editable ? "var(--color-bg-page)" : "var(--color-bg-sunken)", outline: "none", transition: "var(--transition-colors)" }} />
        {stepButton("+", `Increase ${label}`, () => nudge(key, step), !editable || cfg[key] >= max)}
      </div>
    </div>
  );

  // Sideways the whole timer is two columns: what you watch, and what you
  // touch. Stacked it is exactly the layout it has always been.
  const liveColumn = (
    <div style={compact ? { display: "flex", flexDirection: "column" } : undefined}>
      {/* Live display. Sideways it grows to fill its column rather than sitting
          in a pool of empty ground — the clock is what the athlete looks at
          from across the gym, so it gets the space the layout frees up. */}
      <div style={{
        background: panelColor, borderRadius: "var(--radius-md)",
        padding: compact ? "var(--space-2) var(--space-3)" : "var(--gap-section)",
        textAlign: "center", transition: "var(--transition-colors)",
        ...(compact ? { flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" } : null),
      }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)", color: idle ? "var(--color-text-muted)" : "var(--color-text-inverse-muted)" }}>
          {phaseLabel}
        </div>
        {/* The clock keeps as much of its size as the screen allows: sideways
            it is the tallest thing on the page and everything else has to fit
            beside it. */}
        <div style={{ fontFamily: "var(--font-display)", fontSize: compact ? "clamp(40px, 13vh, 64px)" : "60px", fontWeight: 800, letterSpacing: "-1px", fontVariantNumeric: "tabular-nums", color: idle ? "var(--color-text-primary)" : "var(--color-text-inverse)", lineHeight: 1.1 }}>
          {/* Before a run the headline number is the whole session; during and
              after it, the phase on the clock. */}
          {st.phase === "idle" ? fmt(total) : fmt(st.remaining)}
        </div>
        {st.phase === "idle" ? (
          // Deliberately `st.phase === "idle"`, not the broader `idle` flag
          // (which also covers "done") — once a run has finished, the boxes
          // below are a better readout than reverting to this pre-run
          // summary: "3 completed / 3 total" says the block got done, where
          // "3 rounds total" alone doesn't.
          <div style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)" }}>
            {`${cfg.rounds} rounds × ${cfg.sets} sets · ${fmt(total)} total`}
          </div>
        ) : (
          /* Progress as boxes rather than "n/N" lines — colour does the work
             an icon would (done vs the fixed target are two different
             colours, not two halves of the same number), and from across a
             gym or over a treadmill rail a box reads faster than a fraction
             does. Left-aligned rather than centred with everything else in
             this panel: a deliberate, separate readout, not more clock copy.
             Two pairs, same colour roles both times (done = light, fixed
             target = ochre) — rounds for the whole session, sets for the
             round in progress right now. */
          <>
            <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-start", marginTop: "var(--space-1)" }}>
              <RoundBox value={completed} label="COMPLETED ROUNDS" background="var(--color-bg-page)" color="var(--color-text-primary)" compact={compact} />
              <RoundBox value={cfg.rounds} label="TOTAL ROUNDS" background="var(--ochre)" color="var(--bark-950)" compact={compact} />
            </div>
            <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-start", marginTop: "var(--space-1)" }}>
              <RoundBox value={completedSets} label="COMPLETED SETS" background="var(--color-bg-page)" color="var(--color-text-primary)" compact={compact} />
              <RoundBox value={cfg.sets} label="TOTAL SETS" background="var(--ochre)" color="var(--bark-950)" compact={compact} />
            </div>
          </>
        )}
      </div>

      {/* Progress through the whole session, not just the phase on screen */}
      <div role="progressbar" aria-label="Session progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        style={{ height: "6px", background: "var(--color-bg-sunken)", borderRadius: "var(--radius-pill)", overflow: "hidden", marginTop: "var(--space-2)" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: barColor, transition: "var(--transition-colors)" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-2)", fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)", marginTop: "var(--space-1)", marginBottom: compact ? 0 : "14px" }}>
        <span>{pct}% COMPLETE</span>
        <span>{fmt(left)} LEFT OF {fmt(total)}</span>
      </div>
    </div>
  );

  const controlColumn = (
    <div>
      {/* Controls come first, not last. Stacked on a phone, these used to sit
          below five config fields plus "Restore defaults" — on an iPhone
          that routinely put Start/Pause below the fold, exactly where you
          can't reach it mid-set. The fields are disabled the instant the
          clock is running anyway (see `editable`), so there's nothing lost
          by putting the one control you need while running ahead of the
          five you only need before it. */}
      <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: compact ? "var(--space-2)" : "var(--space-3)" }}>
        {!running ? (
          <Button variant="primary" size={compact ? "sm" : "md"} onClick={startOrResume} style={{ flex: 1 }}>
            {idle ? "Start" : "Resume"}
          </Button>
        ) : (
          <Button variant="outline" size={compact ? "sm" : "md"} onClick={() => setRunning(false)} style={{ flex: 1 }}>
            Pause
          </Button>
        )}
        <Button variant="ghost" size={compact ? "sm" : "md"} onClick={reset}>Reset</Button>
      </div>

      {/* Config. Two columns sideways — five fields in a single row would leave
          each one too narrow to type into. */}
      <div style={{ display: "grid", gridTemplateColumns: compact ? "repeat(2, minmax(0, 1fr))" : "repeat(auto-fit, minmax(150px, 1fr))", gap: compact ? "var(--space-1) var(--space-2)" : "var(--space-2)", marginBottom: "var(--space-2)" }}>
        {FIELDS.map(numField)}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Button variant="ghost" size={compact ? "sm" : "md"} onClick={() => { setDrafts({}); setCfg(TIMER_DEFAULTS); }} disabled={!editable}>
          Restore defaults
        </Button>
      </div>
    </div>
  );

  return (
    <div style={{
      background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-lg)",
      boxShadow: "var(--shadow-card)", padding: compact ? "var(--space-2)" : "var(--space-3)",
      ...(compact
        ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.1fr)", gap: "var(--space-3)", alignItems: "stretch" }
        : null),
    }}>
      {liveColumn}
      {controlColumn}
    </div>
  );
}

/** One of the two round-progress boxes — see the comment where it's used. */
function RoundBox({
  value, label, background, color, compact,
}: { value: number; label: string; background: string; color: string; compact: boolean }) {
  return (
    <div
      role="group"
      aria-label={`${label.toLowerCase()} ${value}`}
      style={{
        background, color, borderRadius: "var(--radius-sm)",
        padding: compact ? "4px 10px" : "6px 14px", textAlign: "center", minWidth: compact ? "52px" : "64px",
      }}
    >
      <div style={{
        fontFamily: "var(--font-mono)", fontWeight: 800, fontVariantNumeric: "tabular-nums",
        fontSize: compact ? "18px" : "22px", lineHeight: 1.1,
      }}>
        {value}
      </div>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "9px", letterSpacing: "0.5px", marginTop: "2px" }}>
        {label}
      </div>
    </div>
  );
}
