import { authedRoute } from "@/lib/api-route";
import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { buildStrengthSummary, type LoggedWorkoutRow } from "@/lib/programs/strength-summary";
import { buildProgramBrief, type ProgramRow } from "@/lib/programs/program-brief";
import { buildCatalogue, resolveProgramHandles, type CatalogueRow } from "@/lib/programs/exercise-handles";
import { COACHING_METHODOLOGY } from "@/lib/coaching/methodology";
import { normaliseTimedPrescription } from "@/lib/workout/duration";
import {
  TRAINING_TYPE_IDS,
  exerciseQualifiesForType,
  type TrainingTypeId,
  type QualifyingExercise,
} from "@/lib/programs/training-types";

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

type PrefsLike = {
  equipment?: string | null;
  homeEquipment?: string[] | null;
  avoidedExerciseIds?: string[] | null;
  daysPerWeek?: number | null;
  trainingTypes?: string[] | null;
} | null;

/**
 * Exactly one session count and one type list — never two that disagree. A
 * request field overrides saved preferences; preferences.daysPerWeek is the
 * only fallback for session count (methodology.ts is told to ignore it
 * directly, since this is the value that actually reaches the prompt).
 * Missing on both sides falls back to a plain default, never null — the
 * prompt instructs "generate EXACTLY N sessions" and needs a real number.
 */
function resolveSessionsPerWeek(requested: number | null | undefined, prefs: PrefsLike): number {
  return requested ?? prefs?.daysPerWeek ?? 3;
}

/** Same one-value rule for training types — defaults to Weights only when
 *  nothing was requested and nothing is saved (docs/program-creation.md:
 *  "if no types are saved, use Weights"). */
function resolveTrainingTypes(requested: TrainingTypeId[] | null | undefined, prefs: PrefsLike): TrainingTypeId[] {
  if (requested && requested.length > 0) return requested;
  const saved = (prefs?.trainingTypes ?? []) as TrainingTypeId[];
  return saved.length > 0 ? saved : ["weights"];
}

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

// A string tuple cast for z.enum — TRAINING_TYPE_IDS is the single source of
// truth (src/lib/programs/training-types.ts), not re-declared here.
const trainingTypeIdSchema = z.enum(TRAINING_TYPE_IDS as [TrainingTypeId, ...TrainingTypeId[]]);

const intakeSchema = z.object({
  blockGoal: z.string().max(200).optional().nullable(),
  weeks: z.number().int().min(1).max(16).optional().nullable(),
  focus: z.string().max(500).optional().nullable(),
  speed: z.enum(["quick", "detailed"]).optional().nullable(),
  // Both optional — the New program screen doesn't send these yet (Step 3).
  // When present they override saved preferences (see the route body); when
  // ABSENT the route falls back to preferences, then to Weights. Present but
  // INVALID (wrong type, out of range, empty array) is a 422, never silently
  // ignored — see docs/program-creation.md's "Bad input" problem.
  sessionsPerWeek: z.number().int().min(1).max(7).optional().nullable(),
  trainingTypes: z.array(trainingTypeIdSchema).min(1).optional().nullable(),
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
      // Which training type this section belongs to — checked against the
      // athlete's chosen types (see draftViolations) and against what each
      // of its exercises actually qualifies for. See COACHING_METHODOLOGY's
      // "SESSION STRUCTURE".
      trainingType: trainingTypeIdSchema,
      timeCapSeconds: z.number().int().min(0).max(7200).optional().nullable(),
      workSeconds: z.number().int().min(0).max(3600).optional().nullable(),
      restBetweenRoundsSeconds: z.number().int().min(0).max(3600).optional().nullable(),
      rounds: z.number().int().min(0).max(100).optional().nullable(),
      exercises: z.array(z.object({
        libraryExerciseId: z.string(),
        sets: z.number(),
        warmupSets: z.number().int().min(0).max(8).optional(),
        reps: z.string(),
        /** Seconds per set for a held movement. See lib/workout/duration. */
        durationSeconds: z.number().int().min(1).max(3600).optional().nullable(),
        /** Metres per set for a distance-based movement. See lib/workout/distance. */
        distanceMeters: z.number().positive().max(100_000).optional().nullable(),
        loadTarget: z.number().optional(),
        restSeconds: z.number().optional(),
        notes: z.string().optional(),
      })),
    })),
  })),
});

// A section playing the warm-up/cool-down role for its session — named per
// COACHING_METHODOLOGY's SESSION STRUCTURE ("Warm-up", "Gentle start",
// "Easy finish", "Cool-down"). Mobility work here is always allowed
// regardless of chosen types; it never counts as "Mobility was chosen".
const WARMUP_OR_COOLDOWN_NAME = /warm-?up|gentle start|cool-?down|easy finish/i;

type DraftSection = { name: string; trainingType: TrainingTypeId; exercises: Array<{ libraryExerciseId: string }> };
type DraftSession = { sections: DraftSection[] };
type LibraryLookup = Map<string, QualifyingExercise>;

/**
 * The four checks docs/program-creation.md requires before a draft is
 * shown: the right number of sessions, every chosen type represented
 * somewhere real, no section using an unchosen type (mobility warm-ups/
 * cool-downs excepted), and every exercise fitting its own section's type.
 * Rejected the same way as an AMRAP violation or an off-library reference —
 * never silently trimmed or relabelled, and never retried automatically
 * (each attempt costs money).
 */
function trainingTypeViolations(
  sessions: DraftSession[],
  sessionsPerWeek: number,
  chosenTypes: TrainingTypeId[],
  libraryById: LibraryLookup,
): string[] {
  const problems: string[] = [];

  if (sessions.length !== sessionsPerWeek) {
    problems.push(`${sessionsPerWeek} sessions were requested but the draft has ${sessions.length}`);
  }

  const allSections = sessions.flatMap((s) => s.sections);
  const isWarmupOrCooldown = (sec: DraftSection) => WARMUP_OR_COOLDOWN_NAME.test(sec.name);

  for (const type of chosenTypes) {
    const represented = allSections.some((sec) => sec.trainingType === type && !isWarmupOrCooldown(sec));
    if (!represented) {
      problems.push(`chosen type "${type}" doesn't appear in any section other than a warm-up or cool-down`);
    }
  }

  for (const sec of allSections) {
    const allowed = chosenTypes.includes(sec.trainingType) || (sec.trainingType === "mobility" && isWarmupOrCooldown(sec));
    if (!allowed) {
      problems.push(`"${sec.name}" uses "${sec.trainingType}", which wasn't one of the chosen types`);
    }
  }

  for (const sec of allSections) {
    for (const ex of sec.exercises) {
      const row = libraryById.get(ex.libraryExerciseId);
      // A missing row means it's already an off-library reference, caught
      // and rejected separately above — not re-reported here.
      if (row && !exerciseQualifiesForType(row, sec.trainingType)) {
        problems.push(`an exercise in "${sec.name}" doesn't qualify for its section's type "${sec.trainingType}"`);
      }
    }
  }

  return problems;
}

/**
 * An AMRAP section that couldn't have come from a correct read of §12: a
 * single exercise (AMRAP is a circuit — "as many ROUNDS as possible" needs
 * more than one movement to round through), or one normalised as timed or
 * distance-based (rounds are tallied by completed reps; a held movement has
 * no rep to count, and neither does a movement counted by metres covered).
 * Checked after normalisation, not against the model's raw output — "30s" or
 * "20m" sitting unparsed in reps is exactly the kind of violation this exists
 * to catch, so it has to be checked once that text has been read.
 */
function amrapViolations(
  sessions: Array<{
    sections: Array<{ name: string; type: string; exercises: Array<{ durationSeconds: number | null; distanceMeters: number | null }> }>;
  }>,
): string[] {
  const problems: string[] = [];
  for (const s of sessions) {
    for (const sec of s.sections) {
      if (sec.type !== "amrap") continue;
      if (sec.exercises.length <= 1) {
        problems.push(`"${sec.name}" has only ${sec.exercises.length} exercise — an AMRAP needs more than one`);
      }
      const timed = sec.exercises.filter((e) => e.durationSeconds !== null).length;
      if (timed > 0) {
        problems.push(`"${sec.name}" has ${timed} timed exercise${timed === 1 ? "" : "s"} — AMRAP exercises must be rep-based`);
      }
      const distance = sec.exercises.filter((e) => e.distanceMeters !== null).length;
      if (distance > 0) {
        problems.push(`"${sec.name}" has ${distance} distance-based exercise${distance === 1 ? "" : "s"} — AMRAP exercises must be rep-based`);
      }
    }
  }
  return problems;
}

export const POST = authedRoute(async ({ userId, db: supabase, request }) => {
  // This route keeps its own catch, unlike the others. A generation failure is
  // usually the Anthropic call — a 400, a rate limit, an overload — and the
  // athlete needs to see which one. authedRoute's generic 500 would reduce
  // every one of those to "Internal server error" with no way to tell them apart.
  try {
    // Invalid input is rejected outright — it used to be silently ignored and
    // generated with defaults, which meant an athlete could pay for a program
    // they didn't ask for (docs/program-creation.md's "Bad input" problem).
    // A missing body still parses fine (every field is optional); only a
    // present-but-wrong field (e.g. sessionsPerWeek: 10) fails this.
    const intakeResult = intakeSchema.safeParse(await request.json().catch(() => ({})));
    if (!intakeResult.success) {
      return NextResponse.json(
        { error: "Invalid program request", details: intakeResult.error.flatten() },
        { status: 422 },
      );
    }
    const intake = intakeResult.data;
    const blockGoal = intake.blockGoal ?? null;
    const blockWeeks = intake.weeks ?? 4;
    const blockFocus = intake.focus ?? null;
    const speed: Speed = intake.speed ?? "detailed";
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
        .select("id, name, category, muscleGroup, equipment, disciplines")
        .eq("isActive", true)
        .eq("isArchived", false)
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
        .select("id, date, sets:SetLog(setNumber, reps, load, rpe, warmup, exercise:Exercise(name))")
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

    const sessionsPerWeek = resolveSessionsPerWeek(intake.sessionsPerWeek, preferences as PrefsLike);
    const trainingTypes = resolveTrainingTypes(intake.trainingTypes as TrainingTypeId[] | null, preferences as PrefsLike);

    // Restrict the catalogue to equipment the athlete actually has. This both
    // shrinks the (large, per-request) prompt and enforces equipment at the
    // validation layer — the AI can only reference ids we send. Exercises with
    // no equipment tag (mobility/cardio/bodyweight) are always kept. Fall back
    // to the full library if a filter would leave nothing to program with.
    const allowed = allowedEquipment(preferences as PrefsLike);
    const equipmentFiltered = allowed
      ? library.filter((e) => e.equipment == null || allowed.has(e.equipment as string))
      : library;
    const afterEquipment = equipmentFiltered.length > 0 ? equipmentFiltered : library;

    // Closed-vocabulary enforcement for "avoid" (UserPreferences.avoidedExerciseIds,
    // set via the ExercisePicker in preferences): removed from the catalogue
    // outright, same mechanism as equipment filtering above, rather than asked
    // of the model as an instruction it has to remember and honour. A bad
    // choice here simply isn't a choice the model has access to.
    const avoidedIds = new Set((preferences as PrefsLike)?.avoidedExerciseIds ?? []);
    const avoidFiltered = avoidedIds.size > 0 ? afterEquipment.filter((e) => !avoidedIds.has(e.id as string)) : afterEquipment;
    const afterAvoid = avoidFiltered.length > 0 ? avoidFiltered : afterEquipment;

    // Limit to the chosen training types, plus mobility (warm-ups/cool-downs
    // for any type always draw from it — see COACHING_METHODOLOGY). Shrinks
    // the prompt further and, same as equipment above, enforces the choice
    // at the validation layer rather than trusting the model to self-restrict.
    const typeFiltered = afterAvoid.filter(
      (e) =>
        e.category === "mobility" ||
        trainingTypes.some((t) => exerciseQualifiesForType(e as QualifyingExercise, t)),
    );
    const effectiveLibrary = typeFiltered.length > 0 ? typeFiltered : afterAvoid;
    console.log(`[ai] library ${library.length} -> ${effectiveLibrary.length} usable (equipment=${(preferences as PrefsLike)?.equipment ?? "n/a"}, avoided=${avoidedIds.size}, types=${trainingTypes.join(",")})`);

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
      // The single authoritative session count and type list — see
      // resolveSessionsPerWeek/resolveTrainingTypes above and
      // COACHING_METHODOLOGY's "TRAINING TYPES AND SESSION COUNT", which is
      // told to use these and ignore preferences.daysPerWeek directly, so
      // the model is never shown two numbers that could disagree.
      sessionsPerWeek,
      trainingTypes,
      preferences: preferences ? {
        primaryGoal: preferences.primaryGoal,
        experienceLevel: preferences.experienceLevel,
        sessionLengthMin: preferences.sessionLengthMin,
        equipment: preferences.equipment,
        homeEquipment: preferences.homeEquipment,
        focusMuscleGroups: preferences.focusMuscleGroups,
        trainingQualities: preferences.trainingQualities,
        improvementFocus: preferences.improvementFocus,
        preferredExercises: preferences.preferredExercises,
        // avoidedExerciseIds is NOT sent — those rows are already excluded
        // from the LIBRARY catalogue above (effectiveLibrary), so the model
        // has no way to select one rather than being asked not to.
        // coreLifts (optional, athlete-chosen) replaces what used to be an
        // unconditional "squat/hinge/horizontal-press/vertical-pull" default
        // for every athlete — see COACHING_METHODOLOGY's "KEY LIFTS".
        coreLifts: preferences.coreLifts,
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

    const systemPrompt = `${COACHING_METHODOLOGY}

LIBRARY (format: code | name [muscle / equipment] (qualifying training type(s))):
${catalogue}

WEEK FOCUS: return a "weekFocus" array with exactly blockWeeks entries, one per week, each { week (1-based integer), focus, detail }. "focus" must be exactly one of: "Technique" (learning or grooving patterns), "Accumulation" (adding sets/volume), "Intensification" (adding load/intensity), "Peak" (heaviest or testing week), "Deload" (planned back-off), "Progression" (steady progress, nothing more specific). "detail" is ONE short line an athlete reads before training — what to do differently this week, e.g. "Add a set to the main lift; hold load." Every deload week required by the rules above MUST be marked "Deload" here, and the labels must agree with the week-by-week plan in "progression".

Respond ONLY with a single valid JSON object — no markdown, no code fences, no explanation — with exactly these fields: name (string), description (string, block rationale), blockWeeks (integer), progression (string, week-by-week overload plan), gaps (array of strings; [] if none), weekFocus (array of { week (integer), focus (one of the six labels above), detail (string) }, one entry per block week), and sessions (array; each item = { name (string), sections (array of { name (string), type ("reps"|"superset"|"amrap"|"interval"), trainingType (one of "weights"|"hiit"|"cardio"|"yoga"|"pilates"|"mobility"|"plyometrics" — see SESSION STRUCTURE), optional timeCapSeconds (amrap), optional workSeconds + restBetweenRoundsSeconds + rounds (interval), exercises (array of { libraryExerciseId (exact "E" reference code from the LIBRARY, e.g. "E42"), sets (integer working sets; 1 for amrap/interval), warmupSets (integer ramp-up sets — 2-4 on a weights main lift, else 0), reps (string), optional durationSeconds (integer), optional distanceMeters (number), optional loadTarget (number), restSeconds (integer), optional notes (string) }) }) }).

For a movement that is HELD rather than repeated — a plank, a wall sit, a dead hang, a stretch — put the time in durationSeconds (e.g. 30) and set reps to "1". For a movement measured by distance — a carry, a sled push/pull, a shuttle run — put the metres in distanceMeters (e.g. 20) and set reps to "1". Never write time or distance into reps as text: "30s" or "20m" in the reps field is wrong.`;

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
          trainingType: sec.trainingType,
          timeCapSeconds: sec.timeCapSeconds ?? null,
          workSeconds: sec.workSeconds ?? null,
          restBetweenRoundsSeconds: sec.restBetweenRoundsSeconds ?? null,
          rounds: sec.rounds ?? null,
          exercises: sec.exercises.map((e) => ({
            libraryExerciseId: e.libraryExerciseId,
            name: libraryById.get(e.libraryExerciseId)!.name as string,
            sets: e.sets,
            warmupSets: e.warmupSets ?? 0,
            loadTarget: e.loadTarget,
            restSeconds: e.restSeconds,
            // Time is normalised here rather than trusted from the model: it
            // still writes "30s" into reps out of habit, and a duration that
            // only lives in the reps string is the bug this feature removes.
            // Supplies reps, durationSeconds and notes together, so it must
            // come last — it carries a trailing qualifier into the notes.
            ...normaliseTimedPrescription(e, libraryById.get(e.libraryExerciseId)!.name as string),
          })),
        })),
      })),
    };

    // §12 (mandatory): an AMRAP section is a circuit of MORE THAN ONE
    // exercise, and every exercise in it is REP-BASED. Checked after
    // normalisation above, so a duration the model left sitting in reps text
    // is caught here rather than slipping through as an apparently rep-based
    // exercise. Rejected outright, the same as an off-library reference —
    // never silently corrected, because deciding which exercise to add to a
    // one-movement AMRAP is a programming decision, not a mechanical fix.
    const amrapProblems = amrapViolations(enriched.sessions);
    if (amrapProblems.length > 0) {
      await supabase.from("GenerationLog").insert({
        userId: userId, modelVersion: model, promptContext, rawResponse, status: "rejected", gaps,
      });
      return NextResponse.json(
        { error: `An AMRAP section broke the mandatory rule (more than one exercise, all rep-based): ${amrapProblems.join("; ")}. Generation was rejected. Please try again.` },
        { status: 422 },
      );
    }

    // docs/program-creation.md's four checks: right session count, every
    // chosen type actually represented, no unchosen type sneaking in, every
    // exercise fitting its own section's type.
    const typeProblems = trainingTypeViolations(enriched.sessions, sessionsPerWeek, trainingTypes, libraryById as LibraryLookup);
    if (typeProblems.length > 0) {
      await supabase.from("GenerationLog").insert({
        userId: userId, modelVersion: model, promptContext, rawResponse, status: "rejected", gaps,
      });
      return NextResponse.json(
        { error: `The draft didn't match the requested sessions/training types: ${typeProblems.join("; ")}. Generation was rejected. Please try again.` },
        { status: 422 },
      );
    }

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