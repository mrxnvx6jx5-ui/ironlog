import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GeneratePage from "@/app/(dashboard)/generate/page";
import type { TrainingTypeId } from "@/lib/programs/training-types";

/**
 * docs/program-creation.md Step 3 — the New program screen's sessions-per-week
 * stepper, exercise-type chips, equipment-aware disabling, and the "keep
 * everything the athlete entered" rule on a failed generation.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

function jsonRes(body: unknown, ok = true, status = ok ? 200 : 500): Response {
  return { ok, status, json: () => Promise.resolve(body) } as Response;
}

type LibExercise = { id: string; name: string; category: string; muscleGroup: string; equipment: string | null; disciplines: string[] };

function libEx(id: string, category: string, disciplines: string[] = []): LibExercise {
  return { id, name: id, category, muscleGroup: "full_body", equipment: null, disciplines };
}

/** A library with plenty (10) of qualifying exercises for every type by
 *  default — tests override one count to push it below MIN_QUALIFYING_EXERCISES. */
function buildLibrary(overrides: Partial<Record<TrainingTypeId, number>> = {}): LibExercise[] {
  const count = (id: TrainingTypeId) => overrides[id] ?? 10;
  const items: LibExercise[] = [];
  for (let i = 0; i < count("weights"); i++) items.push(libEx(`weights-${i}`, "resistance"));
  for (let i = 0; i < count("cardio"); i++) items.push(libEx(`cardio-${i}`, "cardio"));
  for (let i = 0; i < count("hiit"); i++) items.push(libEx(`hiit-${i}`, "conditioning"));
  for (let i = 0; i < count("plyometrics"); i++) items.push(libEx(`plyo-${i}`, "plyometric"));
  for (let i = 0; i < count("mobility"); i++) items.push(libEx(`mobility-${i}`, "mobility"));
  for (let i = 0; i < count("yoga"); i++) items.push(libEx(`yoga-${i}`, "mobility", ["yoga"]));
  for (let i = 0; i < count("pilates"); i++) items.push(libEx(`pilates-${i}`, "mobility", ["pilates"]));
  return items;
}

const DEFAULT_PREFS = { daysPerWeek: 3, trainingTypes: ["weights"], equipment: "full_gym", homeEquipment: [] };

const MINIMAL_PROGRAM = {
  name: "Test Block", description: "d", blockWeeks: 4, progression: "p", gaps: [],
  sessions: [{ name: "Day 1", sections: [{ name: "Main", type: "reps", trainingType: "weights", exercises: [] }] }],
};

function stubFetch(opts: {
  prefs?: Record<string, unknown> | null;
  prefsOk?: boolean;
  library?: LibExercise[];
  generateError?: string;
}) {
  const { prefs = DEFAULT_PREFS, prefsOk = true, library = buildLibrary(), generateError } = opts;
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ url, method, body: init?.body ? JSON.parse(init.body as string) : undefined });

    if (url.includes("/api/ai/logs")) return Promise.resolve(jsonRes([]));
    if (url.includes("/api/onboarding")) {
      if (!prefsOk) return Promise.resolve(jsonRes({}, false, 500));
      return Promise.resolve(jsonRes({ preferences: prefs }));
    }
    if (url.includes("/api/library")) return Promise.resolve(jsonRes({ exercises: library }));
    if (url.includes("/api/ai")) {
      if (generateError) return Promise.resolve(jsonRes({ error: generateError }, false, 422));
      return Promise.resolve(jsonRes({ generationId: "g1", model: "claude-haiku-4-5", program: MINIMAL_PROGRAM }));
    }
    return Promise.resolve(jsonRes({}));
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

/** Waits for both the preferences and library fetches to settle — the
 *  sessions-per-week stepper shows the saved value once they have. */
async function waitForLoaded(sessionsPerWeek = DEFAULT_PREFS.daysPerWeek) {
  await waitFor(() => expect(screen.getByText(String(sessionsPerWeek))).toBeInTheDocument());
}

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe("GeneratePage — prefilled values", () => {
  it("prefills sessions per week and exercise types from saved preferences", async () => {
    stubFetch({ prefs: { daysPerWeek: 5, trainingTypes: ["yoga", "mobility"], equipment: "full_gym", homeEquipment: [] } });
    render(<GeneratePage />);
    await waitForLoaded(5);
    expect(screen.getByRole("button", { name: "Yoga" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Mobility" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Weights" })).toHaveAttribute("aria-pressed", "false");
  });

  it("falls back to Weights when nothing is saved", async () => {
    stubFetch({ prefs: { daysPerWeek: 3, trainingTypes: [], equipment: "full_gym", homeEquipment: [] } });
    render(<GeneratePage />);
    await waitForLoaded(3);
    expect(screen.getByRole("button", { name: "Weights" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("GeneratePage — override without changing saved settings", () => {
  it("sends the overridden choices to the model without ever writing them back to preferences", async () => {
    const calls = stubFetch({});
    render(<GeneratePage />);
    await waitForLoaded(3);

    fireEvent.click(screen.getByRole("button", { name: "More sessions per week" }));
    fireEvent.click(screen.getByRole("button", { name: "Yoga" }));
    await waitFor(() => expect(screen.getByText("4")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /Generate new training block/ }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/ai") && c.method === "POST")).toBe(true));

    const generateCall = calls.find((c) => c.url.includes("/api/ai") && c.method === "POST" && !c.url.includes("logs"));
    expect(generateCall?.body).toMatchObject({ sessionsPerWeek: 4, trainingTypes: ["weights", "yoga"] });

    // Nothing was written back to the athlete's saved preferences.
    expect(calls.some((c) => c.url.includes("/api/onboarding") && c.method !== "GET")).toBe(false);
  });
});

describe("GeneratePage — no types selected", () => {
  it("disables Generate and explains why once every type is deselected", async () => {
    stubFetch({});
    render(<GeneratePage />);
    await waitForLoaded(3);

    fireEvent.click(screen.getByRole("button", { name: "Weights" })); // the only selected type — deselect it
    expect(await screen.findByText("Pick at least one exercise type to generate a program.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate new training block/ })).toBeDisabled();
  });
});

describe("GeneratePage — more types than sessions", () => {
  it("says sessions will combine types once more types are chosen than there are sessions", async () => {
    stubFetch({ prefs: { daysPerWeek: 1, trainingTypes: ["weights"], equipment: "full_gym", homeEquipment: [] } });
    render(<GeneratePage />);
    await waitForLoaded(1);

    fireEvent.click(screen.getByRole("button", { name: "Yoga" }));
    expect(await screen.findByText("Some sessions will combine types.")).toBeInTheDocument();
  });
});

describe("GeneratePage — a type with too few exercises", () => {
  it("greys out and explains a type below the minimum qualifying exercise count", async () => {
    stubFetch({ library: buildLibrary({ yoga: 2 }) });
    render(<GeneratePage />);
    await waitForLoaded(3);

    const yogaButton = await screen.findByRole("button", { name: "Yoga" });
    await waitFor(() => expect(yogaButton).toBeDisabled());
    expect(screen.getByText(/Yoga.*greyed out — fewer than 8 exercises/)).toBeInTheDocument();

    fireEvent.click(yogaButton);
    expect(yogaButton).toHaveAttribute("aria-pressed", "false"); // the click had no effect
  });
});

describe("GeneratePage — preferences failing to load", () => {
  it("shows an error and disables Generate rather than guessing", async () => {
    stubFetch({ prefsOk: false });
    render(<GeneratePage />);
    expect(await screen.findByText(/Could not load your training preferences/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate new training block|Loading your preferences/ })).toBeDisabled();
  });
});

describe("GeneratePage — a failed generation keeps the form", () => {
  it("keeps every entered value after the model call fails", async () => {
    stubFetch({ generateError: "The AI coach is unavailable right now." });
    render(<GeneratePage />);
    await waitForLoaded(3);

    fireEvent.click(screen.getByRole("button", { name: "More sessions per week" })); // -> 4
    fireEvent.click(screen.getByRole("button", { name: "Yoga" })); // weights + yoga
    fireEvent.change(screen.getByPlaceholderText("e.g. build strength on squat & bench"), { target: { value: "build my deadlift" } });
    fireEvent.change(screen.getByPlaceholderText("e.g. posterior chain, upper body"), { target: { value: "posterior chain" } });

    fireEvent.click(screen.getByRole("button", { name: /Generate new training block/ }));
    expect(await screen.findByText("The AI coach is unavailable right now.")).toBeInTheDocument();

    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Weights" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Yoga" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByPlaceholderText("e.g. build strength on squat & bench")).toHaveValue("build my deadlift");
    expect(screen.getByPlaceholderText("e.g. posterior chain, upper body")).toHaveValue("posterior chain");
  });
});
