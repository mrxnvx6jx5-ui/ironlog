import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

const generatedProgramSchema = z.object({
  name: z.string(),
  description: z.string(),
  sessions: z.array(z.object({
    name: z.string(),
    exercises: z.array(z.object({
      name: z.string(),
      sets: z.number(),
      reps: z.string(),
      loadTarget: z.number().optional(),
      notes: z.string().optional(),
    })),
  })),
});

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: programs } = await supabase
      .from("Program")
      .select("*, sessions:Session(*, exercises:Exercise(*))")
      .eq("userId", user.id)
      .order("createdAt", { ascending: false })
      .limit(1);

    const fourWeeksAgo = new Date();
    fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28);

    const { data: feedback } = await supabase
      .from("TrainingFeedback")
      .select("*")
      .eq("userId", user.id)
      .gte("date", fourWeeksAgo.toISOString())
      .order("date", { ascending: false })
      .limit(10);

    const { data: recentLogs } = await supabase
      .from("WorkoutLog")
      .select("*, sets:SetLog(*)")
      .eq("userId", user.id)
      .order("date", { ascending: false })
      .limit(5);

    const { data: preferences } = await supabase
      .from("UserPreferences")
      .select("*")
      .eq("userId", user.id)
      .maybeSingle();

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
        focusMuscleGroups: preferences.focusMuscleGroups,
        preferredExercises: preferences.preferredExercises,
        avoidedExercises: preferences.avoidedExercises,
        repRangeStyle: preferences.repRangeStyle,
        injuries: preferences.injuries,
        pastInjuries: preferences.pastInjuries,
        healthConditions: preferences.healthConditions,
        constraints: preferences.constraints,
        ageYears: preferences.ageYears,
        bodyweightKg: preferences.bodyweightKg,
      } : null,
      currentProgram: currentProgram ? {
        name: currentProgram.name,
        goal: currentProgram.goal,
        sessions: currentProgram.sessions,
      } : null,
      recentFeedbackAverage: avgFeedback,
      feedbackEntries: feedback?.length || 0,
      recentWorkouts: recentLogs?.length || 0,
    }, null, 2);

    const systemPrompt = `You are an expert strength and conditioning coach. Generate a personalised training program based on the athlete's current program, recent performance, and feedback data.

Programming principles to follow:
- Progressive overload: increase volume or intensity each week
- If average soreness > 3.5 or difficulty > 4, reduce volume by 10-15%
- If average energy < 2.5 or motivation < 2.5, include a deload week
- If sleep quality < 2.5, prioritise recovery with lower intensity
- Maintain specificity to the athlete's stated goal
- Typical structure: 3-6 exercises per session

Honour the athlete's stated preferences when present (the "preferences" object):
- primaryGoal drives exercise selection, rep ranges and intensity
- Generate exactly daysPerWeek sessions; keep each session within sessionLengthMin
- Only prescribe exercises possible with their equipment (full_gym | home | minimal)
- experienceLevel sets complexity and volume (beginners: simpler, lower volume)
- Emphasise focusMuscleGroups; lean on preferredExercises; honour repRangeStyle
- NEVER include anything listed in injuries or avoidedExercises; substitute safe alternatives
- Account for pastInjuries (avoid aggravating previously injured areas) and healthConditions (adjust intensity/exercise choice safely)
- Respect any additional constraints
If preferences are null, fall back to 3-5 sessions per week and infer from history.

Respond ONLY with a valid JSON object matching this exact structure, no markdown, no explanation:
{
  "name": "Program name",
  "description": "Brief description of the block and rationale",
  "sessions": [
    {
      "name": "Session name",
      "exercises": [
        {
          "name": "Exercise name",
          "sets": 3,
          "reps": "8-10",
          "loadTarget": 80,
          "notes": "Optional coaching note"
        }
      ]
    }
  ]
}`;

    const client = new Anthropic();
    const message = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 2000,
      messages: [
        {
          role: "user",
          content: `Generate a new 4-week training block based on this athlete data:\n\n${promptContext}`,
        },
      ],
      system: systemPrompt,
    });

    const rawResponse = message.content[0].type === "text" ? message.content[0].text : "";

    let parsed;
    try {
      parsed = JSON.parse(rawResponse);
      generatedProgramSchema.parse(parsed);
    } catch {
      return NextResponse.json({ error: "AI returned invalid program structure" }, { status: 500 });
    }

    const { data: generationLog, error: logError } = await supabase
      .from("GenerationLog")
      .insert({
        userId: user.id,
        modelVersion: "claude-sonnet-4-6",
        promptContext,
        rawResponse,
        status: "draft",
      })
      .select()
      .single();

    if (logError) {
      return NextResponse.json({ error: logError.message }, { status: 500 });
    }

    return NextResponse.json({
      generationId: generationLog.id,
      program: parsed,
    }, { status: 201 });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}