import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExerciseDetailPage from "@/app/(dashboard)/history/exercise/[name]/page";

/**
 * The exercise history screen: flags a wrong weight, lets it be corrected
 * through the real edit sheet, and refreshes the PB/chart stats afterwards.
 * docs/edit-history-weights.md Step 3's "stats updating after a save".
 */

const push = vi.fn();
// A stable reference — the real useRouter() is stable across renders too.
// A fresh object per call changed loadHistory's (useCallback([router]))
// identity every render, which re-fired the fetch effect in a loop and made
// the error/loading state flicker under real timing.
const router = { push, back: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ name: "Dumbbell Lunges" }),
  usePathname: () => "/history/exercise/Dumbbell%20Lunges",
}));

type Set = {
  id: string;
  exerciseName: string;
  setNumber: number;
  reps: number;
  load: number;
  rpe: null;
  warmup: boolean;
  durationSeconds: null;
  distanceMeters: null;
  originalLoad: number | null;
  loadConfirmedAt: string | null;
};

const DATES = Array.from({ length: 11 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`);

function buildWorkouts(badLoad = 200) {
  return DATES.map((date, i) => ({
    id: `w${i}`,
    date,
    notes: null,
    sessionName: "Lower",
    feedback: null,
    sets: [
      {
        id: `s${i}`,
        exerciseName: "Dumbbell Lunges",
        setNumber: 1,
        reps: 8,
        load: i === 5 ? badLoad : 20,
        rpe: null,
        warmup: false,
        durationSeconds: null,
        distanceMeters: null,
        originalLoad: null,
        loadConfirmedAt: null,
      } as Set,
    ],
  }));
}

function stubFetch(workouts: ReturnType<typeof buildWorkouts>, patch: (body: Record<string, unknown>) => { ok: boolean; status: number; body: unknown }) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.includes("/api/exercise-animation")) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ animation: null }) } as Response);
    }
    if (url.includes("/api/history") && method === "GET") {
      // A real fetch always parses a fresh object graph — clone here too, so
      // a later in-place mutation doesn't make React bail out of re-rendering
      // on a reference-equal setState (which res.json() never produces).
      const snapshot = JSON.parse(JSON.stringify(workouts));
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ workouts: snapshot }) } as Response);
    }
    if (url.includes("/sets") && method === "PATCH") {
      const result = patch(JSON.parse(init?.body as string));
      return Promise.resolve({ ok: result.ok, status: result.status, json: () => Promise.resolve(result.body) } as Response);
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => push.mockClear());
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe("ExerciseDetailPage", () => {
  it("flags the wrong set, corrects it through the sheet, and refreshes the stats", async () => {
    const workouts = buildWorkouts();
    stubFetch(workouts, (body) => {
      const ids = (body.setIds as string[]) ?? [body.setId as string];
      const target = workouts.flatMap((w) => w.sets).find((s) => ids.includes(s.id));
      if (!target || target.load !== body.expectedLoad) return { ok: false, status: 409, body: {} };
      target.originalLoad = target.originalLoad ?? (body.expectedLoad as number);
      target.load = body.newLoad as number;
      return { ok: true, status: 200, body: { sets: [target] } };
    });

    render(<ExerciseDetailPage />);

    await screen.findByText("1 set looks wrong. It may be affecting your personal best.");
    expect(screen.getAllByText("200 kg").length).toBeGreaterThan(0); // HEAVIEST, before the fix

    fireEvent.click(screen.getByRole("button", { name: /Set 1: 8 reps at 200 kg, flagged/ }));
    const sheet = screen.getByRole("dialog");
    fireEvent.change(within(sheet).getByLabelText("Weight (per hand)"), { target: { value: "20" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getAllByText("20 kg").length).toBeGreaterThan(0)); // HEAVIEST + AVG, after
    expect(screen.queryByText(/looks wrong/)).not.toBeInTheDocument();
    expect(screen.getByText("Edited")).toBeInTheDocument();
  });

  it("shows nothing flagged when every set matches the athlete's own history", async () => {
    stubFetch(buildWorkouts(20), () => ({ ok: true, status: 200, body: {} }));
    render(<ExerciseDetailPage />);
    await screen.findAllByText("20 kg"); // confirms data has loaded (HEAVIEST + AVG, both 20)
    expect(screen.queryByText(/looks wrong/)).not.toBeInTheDocument();
    expect(screen.queryByText("Flagged")).not.toBeInTheDocument();
  });

  it("shows an error, not an empty 'no history' state, when the history load fails", async () => {
    // A real incident: /api/history 500ing (a missing column) rendered as
    // "No history recorded for this exercise yet." — indistinguishable from
    // the athlete's data actually being gone.
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/exercise-animation")) {
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ animation: null }) } as Response);
        }
        return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: "Internal server error" }) } as Response);
      }),
    );

    const { container } = render(<ExerciseDetailPage />);

    await within(container).findByText("Could not load your history.");
    expect(within(container).queryByText("No history recorded for this exercise yet.")).not.toBeInTheDocument();
  });
});
