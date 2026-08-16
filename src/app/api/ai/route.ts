import { authedRoute } from "@/lib/api-route";
import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { buildStrengthSummary, type LoggedWorkoutRow } from "@/lib/programs/strength-summary";
import { buildProgramBrief, type ProgramRow } from "@/lib/programs/program-brief";
import { buildCatalogue, resolveProgramHandles, type CatalogueRow } from "@/lib/programs/exercise-handles";

// Speed presets, selectable at program creation. "quick" uses Haiku (fastest
// and cheapest); "detailed" uses Opus (highest-quality periodisation).
//
// `effort` is null on the quick path deliberately: Haiku 4.5 predates the
// effort parameter and rejects `output_config.effort` with a 400. See the
// request builder below, which also skips `thinking` for the same reason.
const MODELS = {
  quick: { model: "claude-haiku-4-5", effort: null },
  detailed: { model: "claude-opus-4-8", effort: "high" },
} as const;
type Speed = keyof typeof MODELS;

// Program generation is a long model call — Opus at high effort can run well
// past a minute — so give it generous headroom (Vercel caps this to the plan's
// max). 60s was cutting off the "detailed" (Opus) path.
export const maxDuration = 300;

// Maps a user's home-gym items (UserPreferences.homeEquipment) to the
// LibraryExercise.equipment categories they unlock. Items that only *enable*
// barbell/dumbbell work (bench, rack) or have no library equipment category
// (jump rope, foam roller) map to nothing — bodyweight is always available.
const HOME_EQUIPMENT_TO_LIBRARY: Record<string, string[]> = {
  // A loaded barbell setup covers the whole bar family (plus plates); trap/EZ
  // bars are the same movement class. Smith and selectorised machines are NOT
  // included — those stay full-gym only.
  barbell: ["barbell", "trapbar", "ezbar", "ez_bar", "plate"],
  dumbbells: ["dumbbell"],
  kettlebells: ["kettlebell"],
  resistance_bands: ["bands"],
  cable_machine: ["cable"],
};

type PrefsLike = { equipment?: string | null; homeEquipment?: string[] | null } | null;

/**
 * The set of LibraryExercise.equipment values the athlete can train with, or
 * `null` when no filtering should apply (full gym, or unknown preferences).
 * Bodyweight is always included; exercises with a null equipment value (e.g.
 * mobility/cardio) are never filtered out (handled by the caller).
 */
function allowedEquipment(prefs: PrefsLike): Set<string> | null {
  if (!prefs || !prefs.equipment || prefs.equipment === "full_gym") return null;
  const allowed = new Set<string>(["bodyweight"]);
  if (prefs.equipment === "home") {
    for (const item of prefs.homeEquipment ?? []) {
      for (const libEq of HOME_EQUIPMENT_TO_LIBRARY[item] ?? []) allowed.add(libEq);
    }
  }
  // "minimal" → bodyweight only (already in the set).
  return allowed;
}

const intakeSchema = z.object({
  blockGoal: z.string().max(200).optional().nullable(),
  weeks: z.number().int().min(1).max(16).optional().nullable(),
  focus: z.string().max(500).optional().nullable(),
  speed: z.enum(["quick", "detailed"]).optional().nullable(),
});

// Layer 2: the model returns library id references, never free-text names.
const generatedProgramSchema = z.object({
  name: z.string(),
  description: z.string(),
  blockWeeks: z.number().int().min(1).max(16),
  progression: z.string(),
  // Declared rather than inferred from the progression prose. Optional so a
  // model that omits it still produces a usable block — the read path falls
  // back to parsing, which is what every pre-existing program relies on.
  weekFocus: z
    .array(
      z.object({
        week: z.number().int().min(1).max(16),
        focus: z.enum(["Technique", "Accumulation", "Intensification", "Peak", "Deload", "Progression"]),
        detail: z.string().max(200),
      }),
    )
    .optional(),
  gaps: z.array(z.string()).optional(),
  sessions: z.array(z.object({
    name: z.string(),
    sections: z.array(z.object({
      name: z.string(),
      type: z.enum(["reps", "superset", "amrap", "interval"]),
      timeCapSeconds: z.number().int().min(0).max(7200).optional().nullable(),
      workSeconds: z.number().int().min(0).max(3600).optional().nullable(),
      restBetweenRoundsSeconds: z.number().int().min(0).max(3600).optional().nullable(),
      rounds: z.number().int().min(0).max(100).optional().nullable(),
      exercises: z.array(z.object({
        libraryExerciseId: z.string(),
        sets: z.number(),
        warmupSets: z.number().int().min(0).max(8).optional(),
        reps: z.string(),
        loadTarget: z.number().optional(),
        restSeconds: z.number().optional(),
        notes: z.string().optional(),
      })),
    })),
  })),
});

export const POST = authedRoute(async ({ userId, db: supabase, request }) => {
  // This route keeps its own catch, unlike the others. A generation failure is
  // usually the Anthropic call — a 400, a rate limit, an overload — and the
  // athlete needs to see which one. authedRoute's generic 500 would reduce
  // every one of those to "Internal server error" with no way to tell them apart.
  try {
    const intake = intakeSchema.safeParse(await request.json().catch(() => ({})));
    const blockGoal = intake.success ? intake.data.blockGoal ?? null : null;
    const blockWeeks = intake.success && intake.data.weeks ? intake.data.weeks : 4;
    const blockFocus = intake.success ? intake.data.focus ?? null : null;
    const speed: Speed = intake.success && intake.data.speed ? intake.data.speed : "detailed";
    const { model, effort } = MODELS[speed];

    const fourWeeksAgo = new Date();
    fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28);

    // Everything the prompt needs, fetched in parallel — these queries are
    // independent, so this costs one round-trip's latency instead of five.
    // Layer 1: the active library is the ONLY permitted exercise set.
    const [
      { data: library },
      { data: programs },
      { data: feedback },
      { data: recentLogs },
      { data: preferences },
    ] = await Promise.all([
      supabase
        .from("LibraryExercise")
        .select("id, name, category, muscleGroup, equipment")
        .eq("isActive", true)
        .order("name", { ascending: true }),
      // Columns are projected, not `*`. Only what buildProgramBrief forwards to
      // the model is fetched — ids, timestamps and FKs are of no use to it and
      // would be billed as input on every request. `ephemeral` is read solely
      // so mid-workout additions can be filtered back out.
      supabase
        .from("Program")
        .select(
          "name, goal, sessions:Session(name, dayOfWeek, order, exercises:Exercise(name, role, sets, reps, loadTarget, order, ephemeral))",
        )
        .eq("userId", userId)
        .order("createdAt", { ascending: false })
        .limit(1),
      supabase
        .from("TrainingFeedback")
        .select("*")
        .eq("userId", userId)
        .gte("date", fourWeeksAgo.toISOString())
        .order("date", { ascending: false })
        .limit(10),
      // Exercise names are joined in so logged loads can be turned into a
      // per-exercise strength picture (see buildStrengthSummary). Without the
      // join a SetLog is just an anonymous number and the model can't tell how
      // close a prescription sits to the athlete's best.
      supabase
        .from("WorkoutLog")
        .select("id, date, sets:SetLog(setNumber, reps, load, rpe, exercise:Exercise(name))")
        .eq("userId", userId)
        .order("date", { ascending: false })
        .limit(30),
      supabase
        .from("UserPreferences")
        .select("*")
        .eq("userId", userId)
        .maybeSingle(),
    ]);

    if (!library || library.length === 0) {
      return NextResponse.json({ error: "The exercise library is empty — an admin must add exercises before a program can be generated." }, { status: 409 });
    }

    // Restrict the catalogue to equipment the athlete actually has. This both
    // shrinks the (large, per-request) prompt and enforces equipment at the
    // validation layer — the AI can only reference ids we send. Exercises with
    // no equipment tag (mobility/cardio/bodyweight) are always kept. Fall back
    // to the full library if a filter would leave nothing to program with.
    const allowed = allowedEquipment(preferences as PrefsLike);
    const filtered = allowed
      ? library.filter((e) => e.equipment == null || allowed.has(e.equipment as string))
      : library;
    const effectiveLibrary = filtered.length > 0 ? filtered : library;
    console.log(`[ai] library ${library.length} -> ${effectiveLibrary.length} usable (equipment=${(preferences as PrefsLike)?.equipment ?? "n/a"})`);

    const libraryById = new Map(effectiveLibrary.map((e) => [e.id as string, e]));
    const validIds = new Set(libraryById.keys());
    // Short handles ("E42") stand in for row UUIDs in the prompt and are
    // resolved back before validation. Built from effectiveLibrary in one pass
    // so the handles the model is shown index the same rows we resolve against.
    const { text: catalogue, idForHandle } = buildCatalogue(
      effectiveLibrary as unknown as CatalogueRow[],
    );

    const currentProgram = programs?.[0];
    const avgFeedback = feedback && feedback.length > 0 ? {
      energy: Math.round(feedback.reduce((a, f) => a + f.energyLevel, 0) / feedback.length * 10) / 10,
      sleep: Math.round(feedback.reduce((a, f) => a + f.sleepQuality, 0) / feedback.length * 10) / 10,
      soreness: Math.round(feedback.reduce((a, f) => a + f.soreness, 0) / feedback.length * 10) / 10,
      motivation: Math.round(feedback.reduce((a, f) => a + f.motivation, 0) / feedback.length * 10) / 10,
      difficulty: Math.round(feedback.reduce((a, f) => a + f.perceivedDifficulty, 0) / feedback.length * 10) / 10,
    } : null;

    const promptContext = JSON.stringify({
      preferences: preferences ? {
        primaryGoal: preferences.primaryGoal,
        experienceLevel: preferences.experienceLevel,
        daysPerWeek: preferences.daysPerWeek,
        sessionLengthMin: preferences.sessionLengthMin,
        equipment: preferences.equipment,
        homeEquipment: preferences.homeEquipment,
        focusMuscleGroups: preferences.focusMuscleGroups,
        trainingQualities: preferences.trainingQualities,
        improvementFocus: preferences.improvementFocus,
        preferredExercises: preferences.preferredExercises,
        avoidedExercises: preferences.avoidedExercises,
        repRangeStyle: preferences.repRangeStyle,
        injuries: preferences.injuries,
        pastInjuries: preferences.pastInjuries,
        healthConditions: preferences.healthConditions,
        constraints: preferences.constraints,
        // sex and ageYears drive the sex/age programming rules in the system
        // prompt. Both are optional in onboarding and may be null — the prompt
        // tells the model to fall back to general adult programming, not guess.
        sex: preferences.sex,
        ageYears: preferences.ageYears,
        bodyweightKg: preferences.bodyweightKg,
      } : null,
      currentProgram: buildProgramBrief(currentProgram as ProgramRow),
      recentFeedbackAverage: avgFeedback,
      feedbackEntries: feedback?.length || 0,
      recentWorkouts: recentLogs?.length || 0,
      // Per-exercise bests and most recent top sets. This is what makes the
      // "deload after near-PR work" rule actionable — without it the model has
      // no idea where a prescribed load sits relative to the athlete's PR.
      strengthHistory: buildStrengthSummary(recentLogs as LoggedWorkoutRow[] | null),
    }, null, 2);

    const systemPrompt = `You are an advanced exercise physiologist and personal trainer designing a periodised training BLOCK (a multi-week mesocycle) for one athlete, based on their preferences, current program, recent logged performance, and feedback.

TAILOR TO PREFERENCES (the "preferences" object) — non-negotiable:
- primaryGoal and the requested block goal drive exercise selection, rep ranges and intensity.
- Generate exactly daysPerWeek sessions; keep each session within sessionLengthMin.
- Only prescribe exercises possible with their equipment (full_gym | home | minimal). If equipment is "home", restrict selection to what's in homeEquipment (an array of available items); if it's empty, assume bodyweight only.
- experienceLevel sets complexity and volume (beginners: simpler, lower volume, technique focus).
- Emphasise focusMuscleGroups and the block focus; lean on preferredExercises; honour repRangeStyle.
- Develop the qualities in trainingQualities (e.g. mobility, flexibility, endurance, power, balance, conditioning) by programming appropriate work alongside the primary goal. If improvementFocus is set, treat it as a priority the block should visibly address.
- NEVER include anything in current injuries or avoidedExercises; substitute safe alternatives. Account for pastInjuries (avoid re-aggravating) and healthConditions (adjust intensity/selection safely). Respect any constraints.
If preferences are null, infer sensibly from history and use 3-5 sessions/week.

SEX-SPECIFIC PROGRAMMING (preferences.sex — "male" | "female" | "other" | null):
These are population tendencies, not rules about an individual. Where strengthHistory or recentFeedbackAverage contradicts the default below, THE ATHLETE'S OWN DATA WINS.
- female: greater fatigue resistance at submaximal loads — tolerates higher weekly sets, higher rep ranges and shorter inter-set rest (60-120s on accessories) than the male default. Upper-body strength is proportionally lower than lower-body, so bias upper-body pressing/pulling toward MORE volume and frequency (aim for the upper half of the set range on upper body). Recovers faster from high-volume/metabolic work, so volume progression can be slightly more aggressive than load progression.
- male: greater absolute strength; needs longer rest at high intensity (180-300s on main lifts ≥85% 1RM). Fatigues more from very high volume — favour intensity progression over piling on sets, and keep weekly volume in the middle of the range.
- other / null: do NOT guess. Program from training history, feedback and stated goals only, and say so in the description.
- If sex is "female" AND ageYears >= 45: treat bone density and lean-mass retention as an explicit block objective — keep genuinely heavy compound work in the program (do not drift to light/high-rep only), and include power or impact work where equipment and injuries allow.
- Do NOT program around the menstrual cycle. The evidence is mixed and the app holds no cycle data; adjust to reported energy/soreness feedback instead.

AGE-SPECIFIC PROGRAMMING (preferences.ageYears — may be null):
Age scales four dials: progression increment DOWN, deload frequency UP, per-session volume DOWN, warm-up length UP.
- under 18: technique and movement quality first. Submaximal loads only — NEVER program near-maximal work or a 1RM/PR attempt. Avoid heavy axial spinal loading. Higher frequency, lower intensity, full range of motion.
- 18-34: full trainability. Standard increments; deload every 4-6 weeks.
- 35-49: tendon and connective tissue adapt more slowly than muscle — roughly HALVE the load-progression rate versus a 20-something, extend warm-ups, prefer joint-friendly variations. Deload every 4-5 weeks.
- 50-64: sarcopenia and bone loss are the priority. Keep meaningful intensity (heavy work preserves bone and motor units — do not water the block down), and ADD power work: fast concentric intent at 40-60% 1RM. More recovery between hard sessions; deload every 3-4 weeks.
- 65+: prioritise fall prevention — balance, unilateral and power work over maximal strength. Lower per-session volume, higher frequency, long warm-ups. Never program a 1RM/PR attempt. Avoid prolonged breath-holding (Valsalva) cues on loaded work.
- null age: program as a general adult and avoid maximal testing.

WEEKLY VOLUME: 10-20 hard sets per muscle group per week for hypertrophy; beginners 8-12; 50-64 bias to 10-14; 65+ 8-12. Never raise weekly volume more than ~20% between consecutive weeks.

PERIODISATION: structure the block deliberately (linear for beginners/strength; undulating for intermediate hypertrophy; accumulation→intensification for advanced). Make the final week a deload, or sooner if recent feedback shows soreness > 3.5 / difficulty > 4, or energy/motivation < 2.5.

NEAR-PR WORK AND MANDATORY DELOAD (use the "strengthHistory" lines, which give best load and estimated 1RM per exercise):
"Near-PR" means a prescribed top set at >= 90% of that exercise's estimated 1RM, or a load within 2.5% of the best load ever logged for it.
1. Any week containing near-PR work on ANY main lift MUST be followed immediately by a deload week: volume -40 to -50%, top-set intensity <= 75% of estimated 1RM. State both weeks explicitly in "progression".
2. NEVER program two consecutive near-PR weeks.
3. Do not put near-PR work in a block without a lighter lead-in: the week before should drop volume ~30% while holding intensity.
4. After the deload, resume loading from a NEW baseline of roughly 85-90% of the achieved best — not from the PR itself.
5. If the block would otherwise END on a near-PR week, either move the peak a week earlier or extend the block by one deload week, so the deload lands INSIDE the block.
6. Age and sex modulate frequency: 50+ should meet near-PR work at most once per block; under 18 and 65+ never.
7. If strengthHistory is absent or an exercise has no logged load, treat prescriptions as submaximal — do not assume a PR exists, and do not program a PR attempt on an untested lift.

PROGRESSIVE OVERLOAD: apply correct overload across all blockWeeks and describe it explicitly, week by week, in the "progression" field (e.g. "Wk1 3x8 @RPE7; Wk2 +2.5-5% load; Wk3 add a set; Wk4 deload -40% volume"). Progress via load, reps, sets or density — not everything at once. Anchor starting loads to the "strengthHistory" lines where the exercise appears there, and size the weekly increment to the athlete's age band above.

MUSCLE-GROUP FREQUENCY: train every major muscle group TWICE per week (chest, back, shoulders, quads, posterior chain, arms, core). Distinct main lifts alone do NOT achieve this — the accessories are what close the gap, so each session's accessory work must cover the OTHER sessions' primary emphasis. With 4 sessions use a two-lower/two-upper split (Lower A: squat main, posterior/glute/calf/core accessories; Upper A: horizontal press main, back/rear-delt/biceps accessories; Lower B: hinge main, quad/glute/calf/core accessories; Upper B: vertical pull main, chest/shoulder/triceps accessories). With 3 or fewer sessions use full-body. Never drop the twice-weekly frequency in order to add more exercises to a single session.

KEY LIFTS: anchor the block on four patterns — squat, hinge, horizontal press, vertical pull — expressed by default as BACK SQUAT, DEADLIFT, BENCH PRESS and CHIN-UP where the athlete's equipment and injuries allow; substitute the closest library alternative otherwise (e.g. home/minimal equipment, or a contraindicated pattern). Each takes one session's "Main lift" slot and gets its OWN week-by-week line in "progression", anchored to strengthHistory. The near-PR and mandatory-deload rules above apply PER LIFT, not to the block as a whole — two lifts will reach a near-PR week at different times and each forces its own deload. Chin-up is bodyweight-anchored: "loadTarget" means ADDED load, and progression runs reps at bodyweight → added load once ~8 clean reps hold → fewer reps at the new load. If unassisted working sets aren't yet possible, progress assisted/eccentric variations toward that point and say so in "progression".

VOLUME UNDER A TIME CAP: sessionLengthMin is a hard cap and covers the warm-up plus the strength work. A 45-minute session realistically holds a warm-up, one ramped main lift and 3-4 accessories, which at twice-weekly frequency puts most groups at 8-12 hard sets per week — the LOW end of the range above, and correct when the cap binds. Do NOT inflate set counts to reach the middle of that range, and do NOT overrun the cap to fit them. Session count and duration are fixed; the weekly set figure is a consequence of them.

CONDITIONING: include ~30 minutes of cardio per week by default (more only if primaryGoal is fat loss). Deliver it as 15-minute "interval" or "amrap" finisher sections on the two least fatiguing sessions — keep it OFF the squat and hinge days, where it competes with heavy lower-body work for recovery — or as one standalone session. State the resulting session total in "description" when a finisher takes a session past sessionLengthMin.

EXERCISE VARIATION: do NOT reprint the athlete's last block. Rotate a meaningful share of accessories and vary movement patterns/implements versus the current program and recently logged exercises, while keeping the primary compounds the goal requires.

SESSIONS REPEAT WEEKLY: the sessions you return are the weekly template — they repeat each week for the whole block; progression is applied via the week-by-week "progression" plan, not by rewriting sessions per week. The app schedules the sessions onto the calendar with rest days automatically.

SESSION STRUCTURE — each session is an ordered list of SECTIONS, each with a name and a type:
1. WARM-UP: start every session with a section named "Warm-up", type "reps", containing EXACTLY 3 warm-up exercises relevant to the session's focus (mobility/activation/light-pattern work; low sets 1-2, little/no load).
2. MAIN LIFT: next a section named "Main lift", type "reps", whose FIRST exercise is the session's primary compound and MUST include ramp-up warm-up sets ("warmupSets" 2-4; "sets" = working sets after the ramp-up). It may also hold 1-2 closely-related accessories.
3. ACCESSORIES: one or more sections for the remaining work. Use type "superset" for a section whose exercises are performed back-to-back (2 = superset, 3+ = circuit); otherwise type "reps".
4. FINISHER (optional): a conditioning/metabolic section named "Finisher", type "amrap" (set "timeCapSeconds" — do the exercises for as many rounds as possible) or "interval" (set "workSeconds", "restBetweenRoundsSeconds", "rounds").
Section types: "reps" (straight sets), "superset" (sequence), "amrap" (time cap + rounds), "interval" (work/rest × rounds). For amrap/interval exercises, "sets" should be 1 (one round's prescription).

EXERCISE LIBRARY — CLOSED VOCABULARY (ABSOLUTE, NON-NEGOTIABLE):
You may ONLY select exercises from the LIBRARY listed below. Reference each chosen exercise by its exact reference code — the "E" code before the "|", e.g. "E42" — and put that code in the "libraryExerciseId" field. You must NOT invent new exercises, rename existing ones, output free-text exercise names, or substitute similar-sounding variants. If no library exercise fits an intended stimulus, pick the CLOSEST available one AND add a short description of what was missing to the top-level "gaps" array (e.g. "no leg abduction machine"). Never fabricate a code. Every code you use MUST appear verbatim in the list below — a code that is not in the list will cause the entire program to be rejected.

LIBRARY (format: code | name [muscle / equipment]):
${catalogue}

WEEK FOCUS: return a "weekFocus" array with exactly blockWeeks entries, one per week, each { week (1-based integer), focus, detail }. "focus" must be exactly one of: "Technique" (learning or grooving patterns), "Accumulation" (adding sets/volume), "Intensification" (adding load/intensity), "Peak" (heaviest or testing week), "Deload" (planned back-off), "Progression" (steady progress, nothing more specific). "detail" is ONE short line an athlete reads before training — what to do differently this week, e.g. "Add a set to the main lift; hold load." Every deload week required by the rules above MUST be marked "Deload" here, and the labels must agree with the week-by-week plan in "progression".

Respond ONLY with a single valid JSON object — no markdown, no code fences, no explanation — with exactly these fields: name (string), description (string, block rationale), blockWeeks (integer), progression (string, week-by-week overload plan), gaps (array of strings; [] if none), weekFocus (array of { week (integer), focus (one of the six labels above), detail (string) }, one entry per block week), and sessions (array; each item = { name (string), sections (array of { name (string), type ("reps"|"superset"|"amrap"|"interval"), optional timeCapSeconds (amrap), optional workSeconds + restBetweenRoundsSeconds + rounds (interval), exercises (array of { libraryExerciseId (exact "E" reference code from the LIBRARY, e.g. "E42"), sets (integer working sets; 1 for amrap/interval), warmupSets (integer ramp-up sets — 2-4 on the main lift, else 0), reps (string), optional loadTarget (number), restSeconds (integer), optional notes (string) }) }) }). Every session must start with a Warm-up section and a Main lift section.`;

    const blockBrief = [
      `Design a ${blockWeeks}-week training block.`,
      blockGoal ? `Block goal: ${blockGoal}.` : "",
      blockFocus ? `Block focus: ${blockFocus}.` : "",
      `Set blockWeeks to ${blockWeeks}. Vary exercises from the athlete's current program and recently logged workouts.`,
    ].filter(Boolean).join(" ");

    const client = new Anthropic();

    // Reasoning controls only apply to the models that have them. Opus 4.8 runs
    // adaptive thinking unless told otherwise, and we want the whole token
    // budget on the JSON program rather than on reasoning — so thinking is
    // disabled and effort set explicitly. Haiku 4.5 predates both: omitting
    // `thinking` already means no thinking, and `output_config.effort` is
    // rejected with a 400, so the quick path sends neither.
    const reasoning = effort
      ? { thinking: { type: "disabled" as const }, output_config: { effort } }
      : {};

    const message = await client.messages.create({
      model,
      max_tokens: 16000,
      ...reasoning,
      messages: [
        {
          role: "user",
          content: `${blockBrief}\n\nAthlete data:\n\n${promptContext}`,
        },
      ],
      // Cache the large, stable system prefix (methodology instructions + the
      // exercise-library catalogue, which is deterministic and shared across all
      // requests). Per-user data lives in `messages` after this breakpoint, so it
      // doesn't invalidate the cache. Repeat generations on the same model within
      // the cache window read this prefix at ~0.1x input cost. Cache is
      // model-scoped, so quick (Haiku) and detailed (Opus) cache separately.
      // The prefix is ~14k tokens (it was ~22k before the catalogue moved to
      // short handles), comfortably over Haiku 4.5's 4096-token minimum
      // cacheable prefix (higher than the Opus/Sonnet models').
      system: [
        { type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } },
      ],
    });

    // Surface cache activity so it's easy to confirm hits in the logs.
    const u = message.usage;
    console.log(`[ai] ${model} tokens in=${u.input_tokens} cacheWrite=${u.cache_creation_input_tokens ?? 0} cacheRead=${u.cache_read_input_tokens ?? 0} out=${u.output_tokens}`);

    const rawResponse = message.content.find((b) => b.type === "text")?.text ?? "";
    // Defensive: strip any accidental ```json fences before parsing.
    const jsonText = rawResponse.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();

    let parsed;
    try {
      parsed = generatedProgramSchema.parse(JSON.parse(jsonText));
    } catch {
      return NextResponse.json({ error: "AI returned invalid program structure" }, { status: 500 });
    }

    // Turn the prompt's short handles back into real library ids. A handle that
    // doesn't resolve is left as the model wrote it, so it fails the check
    // below rather than being guessed at — an unknown handle is rejected on
    // exactly the same path as a fabricated id.
    parsed = resolveProgramHandles(parsed, idForHandle);

    const gaps = parsed.gaps ?? [];

    // Layer 2: reject the whole generation if any exercise references an id
    // outside the active library (mirrors "never trust raw LLM output").
    const invalid = parsed.sessions
      .flatMap((s) => s.sections)
      .flatMap((sec) => sec.exercises)
      .filter((e) => !validIds.has(e.libraryExerciseId));
    if (invalid.length > 0) {
      await supabase.from("GenerationLog").insert({
        userId: userId, modelVersion: model, promptContext, rawResponse, status: "rejected", gaps,
      });
      return NextResponse.json({ error: "The AI referenced an exercise outside the library; generation was rejected. Please try again." }, { status: 422 });
    }

    // Enrich each exercise with its authoritative library name for the preview
    // and for the accept step (which recreates rows from this stored JSON).
    const enriched = {
      name: parsed.name,
      description: parsed.description,
      blockWeeks: parsed.blockWeeks,
      progression: parsed.progression,
      weekFocus: parsed.weekFocus ?? null,
      gaps,
      sessions: parsed.sessions.map((s) => ({
        name: s.name,
        sections: s.sections.map((sec) => ({
          name: sec.name,
          type: sec.type,
          timeCapSeconds: sec.timeCapSeconds ?? null,
          workSeconds: sec.workSeconds ?? null,
          restBetweenRoundsSeconds: sec.restBetweenRoundsSeconds ?? null,
          rounds: sec.rounds ?? null,
          exercises: sec.exercises.map((e) => ({
            libraryExerciseId: e.libraryExerciseId,
            name: libraryById.get(e.libraryExerciseId)!.name as string,
            sets: e.sets,
            warmupSets: e.warmupSets ?? 0,
            reps: e.reps,
            loadTarget: e.loadTarget,
            restSeconds: e.restSeconds,
            notes: e.notes,
          })),
        })),
      })),
    };

    const { data: generationLog, error: logError } = await supabase
      .from("GenerationLog")
      .insert({
        userId: userId,
        modelVersion: model,
        promptContext,
        rawResponse: JSON.stringify(enriched),
        status: "draft",
        gaps,
      })
      .select()
      .single();

    if (logError) {
      return NextResponse.json({ error: logError.message }, { status: 500 });
    }

    return NextResponse.json({
      generationId: generationLog.id,
      model,
      program: enriched,
    }, { status: 201 });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
});