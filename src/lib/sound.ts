/**
 * Timer sounds.
 *
 * These are cues heard mid-set, usually with music or a podcast already
 * playing, so the governing requirement is that they MIX rather than interrupt.
 *
 * iOS decides that by audio session category. The default for web audio is
 * effectively "playback", which iOS treats as media — starting it pauses
 * whatever else is playing, and a podcast does not come back on its own. The
 * Audio Session API (Safari 16.4+) lets a page declare "ambient" instead, which
 * mixes with other audio and never takes over the session.
 *
 * The cues are synthesized rather than sampled. The previous version played
 * /bell.mp3 — a 23KB boxing-ring bell — and /rest-start.mp3, which is half a
 * megabyte. Both are the wrong shape for this: long, loud, and attention-
 * grabbing over the top of someone's music. A short two-tone in the register
 * iOS uses for its own notifications carries over a gym without demanding the
 * foreground, and costs no network at all.
 *
 * Web Audio still needs a user gesture before a timer-fired sound will play, so
 * primeAudio() must be called from a tap (starting the timer, ticking a set).
 */

let ctx: AudioContext | null = null;

/**
 * Ask iOS to mix with other audio instead of interrupting it.
 *
 * TRADE-OFF: "ambient" is silenced by the physical Ring/Silent switch. That is
 * the price of not stopping the athlete's music — a session that can interrupt
 * a podcast is by definition one that overrides the silent switch. If cues
 * matter more than background audio, "transient" ducks other audio briefly
 * instead; it is a one-word change here.
 */
function configureAudioSession(): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (!nav.audioSession) return; // Not Safari 16.4+; nothing to configure.
  try {
    nav.audioSession.type = "ambient";
  } catch {
    // Setting an unsupported value throws; the default is no worse than before.
  }
}

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    // Declared before the context exists — iOS binds the category when the
    // session starts, so setting it afterwards does not detach an already
    // interrupted podcast.
    configureAudioSession();
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

/** Unlock audio on a user gesture so timer-fired sounds can play later. */
export function primeAudio(): void {
  configureAudioSession();
  getCtx();
}

/**
 * One note of the cue.
 *
 * A sine with a fast attack and a short exponential decay — the envelope iOS
 * system sounds use. Peak gain is deliberately modest: this plays over music,
 * so it needs to be audible, not dominant.
 */
function tone(freq: number, startOffset: number, durationSec: number, peak = 0.22): void {
  const c = getCtx();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  o.connect(g);
  g.connect(c.destination);
  const t = c.currentTime + startOffset;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
  o.start(t);
  o.stop(t + durationSec + 0.02);
}

/**
 * Rising two-tone — something is starting. A perfect fifth (A5→E6) reads as
 * "go" without the urgency of the old bell.
 */
export function playRestEnd(): void {
  tone(880, 0, 0.18);
  tone(1318.5, 0.09, 0.26);
}

/** Falling two-tone — work has stopped, rest has started. The inverse cue. */
export function playRestStart(): void {
  tone(1318.5, 0, 0.16);
  tone(880, 0.09, 0.24);
}

/**
 * Three descending tones — the round is over. Distinct from the set cues
 * because it means something different: stop counting, the block has moved on.
 */
export function playRoundEnd(): void {
  tone(1046.5, 0, 0.18, 0.24);
  tone(784, 0.14, 0.18, 0.24);
  tone(523.25, 0.28, 0.42, 0.24);
}
