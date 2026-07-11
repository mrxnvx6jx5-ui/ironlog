// Rest-timer sounds. Plays user-supplied audio files from /public when present
// (/rest-start.mp3 at the start of a rest, /bell.mp3 — a boxing-ring bell — at
// the end), and falls back to a synthesized tone so it is never silent.
//
// Web Audio needs a user gesture to start; call primeAudio() from a click/tap
// (e.g. ticking a set) so the end-of-rest bell — fired from a timer — can play.

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

/** Unlock audio on a user gesture so timer-fired sounds can play later. */
export function primeAudio(): void {
  getCtx();
}

function beep(freq: number, durationSec: number): void {
  const c = getCtx();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  o.connect(g);
  g.connect(c.destination);
  const t = c.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
  o.start(t);
  o.stop(t + durationSec + 0.02);
}

/** A metallic, inharmonic ring approximating a boxing bell. */
function synthBell(): void {
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime;
  [1, 2.7, 4.16, 5.43].forEach((mult, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    o.frequency.value = 680 * mult;
    o.connect(g);
    g.connect(c.destination);
    const peak = 0.35 / (i + 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    o.start(t);
    o.stop(t + 1.8);
  });
  // A second strike, like a rung bell.
  window.setTimeout(() => synthBellStrike(), 180);
}

function synthBellStrike(): void {
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.value = 680 * 2.7;
  o.connect(g);
  g.connect(c.destination);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
  o.start(t);
  o.stop(t + 1.3);
}

function playFileOrFallback(src: string, fallback: () => void): void {
  if (typeof window === "undefined") return;
  let handled = false;
  const done = (useFallback: boolean) => {
    if (handled) return;
    handled = true;
    if (useFallback) fallback();
  };
  try {
    const audio = new Audio(src);
    audio.volume = 1;
    audio.addEventListener("error", () => done(true), { once: true });
    audio
      .play()
      .then(() => done(false))
      .catch(() => done(true));
  } catch {
    done(true);
  }
}

/** A distinct descending three-tone marking the end of a round. */
function synthRoundEnd(): void {
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime;
  [523, 392, 262].forEach((f, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "triangle";
    o.frequency.value = f;
    o.connect(g);
    g.connect(c.destination);
    const start = t + i * 0.2;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
    o.start(start);
    o.stop(start + 0.6);
  });
}

/** Short beep marking the start of a rest period. */
export function playRestStart(): void {
  playFileOrFallback("/rest-start.mp3", () => beep(880, 0.15));
}

/** Boxing-ring bell — used for the start and stop of a work period, and end of rest. */
export function playRestEnd(): void {
  playFileOrFallback("/bell.mp3", () => synthBell());
}

/** End-of-round signal (interval timer). Distinct from the work bell. */
export function playRoundEnd(): void {
  playFileOrFallback("/round-end.mp3", () => synthRoundEnd());
}
