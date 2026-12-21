/**
 * Pure view-model helpers for the workout logger.
 *
 * These lived inside log/page.tsx — a 1,262-line client component — which meant
 * real logic (how a session divides into sections, what a block is called, what
 * equipment a session needs) could only be exercised by clicking through a
 * workout. None of it touches React or state, so it belongs here where it can
 * be tested directly.
 */

export type Exercise = { id: string; name: string; role: string | null; sectionId: string | null; order?: number; sets: number; warmupSets: number | null; reps: string; /** Seconds per set when the movement is held rather than repeated — see lib/workout/duration. */ durationSeconds?: number | null; /** Metres per set when the movement is measured by distance rather than reps or time — see lib/workout/distance. */ distanceMeters?: number | null; /** Coach's note. Also where the timed migration parked a "each side" qualifier. */ notes?: string | null; /** Performed on each side separately — logs a left and a right record per set. */ perSide?: boolean | null; loadTarget: number | null; restSeconds: number | null; supersetGroup: string | null; /** The library row it came from — null only on legacy rows. */ libraryExerciseId?: string | null; library: { instructions: string | null; videoUrl: string | null; category: string | null; equipment: string | null; muscleGroup: string | null; /** Exercise-overhaul Step 2 (docs/exercise-overhaul.md) — an LLM rewrite of `instructions`. Null until scripts/rewrite-descriptions.ts has run for this exercise; the UI falls back to `instructions` when it's null. */ content?: { cues: string[]; commonMistake: string } | null } | null; };
export type SessionSection = { id: string; name: string; type: string; timeCapSeconds: number | null; workSeconds: number | null; restSeconds: number | null; setsPerRound: number | null; roundRestSeconds: number | null; rounds: number | null; order: number };
export type Section = { key: string; label: string; type?: string; timeCapSeconds?: number | null; workSeconds?: number | null; restSeconds?: number | null; setsPerRound?: number | null; roundRestSeconds?: number | null; rounds?: number | null; exercises: Exercise[] };
export type Session = { id: string; name: string; exercises: Exercise[]; sections?: SessionSection[] };

export const DEFAULT_REST = 90;

export function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Which section an exercise belongs to (warm-up / main lift / superset / finisher / accessories).
export function sectionInfo(ex: Exercise): { key: string; label: string } {
  if (ex.role === "warmup") return { key: "warmup", label: "Warm-up" };
  if (ex.role === "core") return { key: "core", label: "Main lift" };
  if (ex.supersetGroup) return { key: `ss-${ex.supersetGroup}`, label: `Block ${ex.supersetGroup}` };
  const cat = ex.library?.category;
  if (cat === "conditioning" || cat === "plyometric") return { key: "finisher", label: "Finisher" };
  return { key: "accessory", label: "Accessories" };
}

// Break a session into ordered sections of consecutive same-key exercises.
export function buildSections(exs: Exercise[]): Section[] {
  const out: Section[] = [];
  for (const ex of exs) {
    const info = sectionInfo(ex);
    const last = out[out.length - 1];
    if (last && last.key === info.key) last.exercises.push(ex);
    else out.push({ ...info, exercises: [ex] });
  }
  const hasCore = out.some((s) => s.key === "core");
  for (const s of out) {
    if (s.key.startsWith("ss-")) s.label = s.exercises.length >= 3 ? `Circuit ${s.key.slice(3)}` : `Superset ${s.key.slice(3)}`;
    else if (s.key === "accessory" && !hasCore) s.label = out.length === 1 ? "Workout" : "Exercises";
  }
  return out;
}

// Prefer explicit (freestyle/program) sections; fall back to derived grouping.
export function sectionsFromSession(session: Session): Section[] {
  if (session.sections && session.sections.length > 0) {
    const byId = new Map<string, Exercise[]>();
    for (const ex of session.exercises) {
      const k = ex.sectionId ?? "__none";
      const arr = byId.get(k) ?? [];
      arr.push(ex);
      byId.set(k, arr);
    }
    return [...session.sections].sort((a, b) => a.order - b.order).map((s) => ({
      key: s.id, label: s.name, type: s.type,
      timeCapSeconds: s.timeCapSeconds, workSeconds: s.workSeconds, restSeconds: s.restSeconds,
      setsPerRound: s.setsPerRound, roundRestSeconds: s.roundRestSeconds, rounds: s.rounds,
      exercises: (byId.get(s.id) ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    }));
  }
  return buildSections(session.exercises);
}

/** Role marker. Colour carries the meaning here — Eucalypt for warm-up, Ochre
 *  for the main lift — the way this system uses colour in place of icons. */
export function roleBadge(role: string | null): { text: string; tone: "eucalypt" | "ochre" } | null {
  if (role === "warmup") return { text: "Warm-up", tone: "eucalypt" };
  if (role === "core") return { text: "Core lift", tone: "ochre" };
  return null;
}

export const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: "Barbell", dumbbell: "Dumbbells", kettlebell: "Kettlebell",
  cable: "Cable", machine: "Machine", bands: "Resistance bands",
  bodyweight: "Bodyweight", trapbar: "Trap bar", ezbar: "EZ bar",
  ez_bar: "EZ bar", plate: "Plates",
};

export function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Distinct, human-readable equipment used across a session's exercises. */
export function equipmentSummary(exs: Exercise[]): string[] {
  const seen = new Set<string>();
  for (const ex of exs) {
    const eq = ex.library?.equipment;
    if (eq) seen.add(EQUIPMENT_LABELS[eq] ?? titleCase(eq));
  }
  return [...seen].sort();
}

/** A concise focus line from the muscle groups worked, capped at 20 words. */
export function focusSummary(exs: Exercise[]): string {
  const order: string[] = [];
  const seen = new Set<string>();
  for (const ex of exs) {
    if (ex.role === "warmup") continue; // warm-ups don't define the focus
    const m = ex.library?.muscleGroup;
    if (m && !seen.has(m)) { seen.add(m); order.push(m); }
  }
  if (order.length === 0) return "";
  const labels = order.map((m) => titleCase(m).toLowerCase());
  const phrase = labels.length === 1
    ? labels[0]
    : `${labels.slice(0, -1).join(", ")} & ${labels[labels.length - 1]}`;
  const text = `Targets ${phrase}.`;
  const words = text.split(/\s+/);
  return words.length <= 20 ? text : words.slice(0, 20).join(" ") + "…";
}


// Extract a YouTube video id from watch/youtu.be/embed/shorts URLs. Returns null
// for anything that can't be embedded as a player (e.g. a legacy search link).
export function youTubeId(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") return u.searchParams.get("v");
      const m = u.pathname.match(/^\/(?:embed|shorts|v)\/([^/?#]+)/);
      if (m) return m[1];
    }
  } catch { /* not a URL */ }
  return null;
}
