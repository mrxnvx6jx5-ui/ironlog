import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LibraryExerciseForm, { type LibraryExercise } from "@/components/app/admin/LibraryExerciseForm";

/**
 * docs/admin-ui.md Step 2: the shared add/edit form — cues are editable
 * (because they're what athletes see), an archived exercise opens fully
 * read-only, and a failed save keeps everything the admin typed.
 */

function exercise(over: Partial<LibraryExercise> = {}): LibraryExercise {
  return {
    id: "ex-1", name: "Back Squat", category: "resistance", muscleGroup: "quads", equipment: "barbell",
    instructions: "Bar on back, squat down.", videoUrl: null, isActive: true, isArchived: false,
    status: "available", types: ["weights"], disciplines: [], source: "github", previousName: null,
    cues: null, commonMistake: null, hasArtwork: false,
    ...over,
  };
}

function stubFetch(result: { ok: boolean; status?: number; body?: unknown }) {
  const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve({
      ok: result.ok, status: result.status ?? (result.ok ? 200 : 500),
      json: () => Promise.resolve(result.body ?? {}),
    } as Response),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe("LibraryExerciseForm — editing cues", () => {
  it("shows an editable cues field, not instructions, when cues exist — and saves both cues and the common mistake", async () => {
    const fetchMock = stubFetch({ ok: true, body: exercise({ cues: ["New cue"], commonMistake: "New mistake" }) });
    const onSaved = vi.fn();
    render(
      <LibraryExerciseForm
        mode="edit"
        exercise={exercise({ cues: ["Brace", "Knees out"], commonMistake: "Rounding the back" })}
        onSaved={onSaved}
      />,
    );

    expect(screen.getByLabelText("Cues (one per line)")).toHaveValue("Brace\nKnees out");
    fireEvent.change(screen.getByLabelText("Cues (one per line)"), { target: { value: "Brace harder\nKnees track toes" } });
    fireEvent.change(screen.getByLabelText("Common mistake"), { target: { value: "Heels lifting" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await screen.findByRole("button", { name: "Save changes" }); // settles after the stubbed call resolves
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toMatchObject({ cues: ["Brace harder", "Knees track toes"], commonMistake: "Heels lifting" });
    expect(onSaved).toHaveBeenCalled();
  });
});

describe("LibraryExerciseForm — a failed save keeps the form", () => {
  it("keeps every typed value after the save fails", async () => {
    stubFetch({ ok: false, body: { error: "Could not save this exercise." } });
    render(<LibraryExerciseForm mode="create" onSaved={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Name *"), { target: { value: "Incline Cable Fly" } });
    fireEvent.change(screen.getByLabelText("Category *"), { target: { value: "resistance" } });
    fireEvent.change(screen.getByLabelText("Muscle group *"), { target: { value: "chest" } });
    fireEvent.change(screen.getByLabelText("Instructions / key points *"), { target: { value: "Press the handles together." } });
    fireEvent.click(screen.getByRole("button", { name: "Add to library" }));

    expect(await screen.findByText("Could not save this exercise.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name *")).toHaveValue("Incline Cable Fly");
    expect(screen.getByLabelText("Category *")).toHaveValue("resistance");
    expect(screen.getByLabelText("Instructions / key points *")).toHaveValue("Press the handles together.");
  });
});

describe("LibraryExerciseForm — duplicate name", () => {
  it("warns which status the name clashes with, before the admin can save", () => {
    render(
      <LibraryExerciseForm
        mode="create"
        existingNames={[{ name: "Back Squat", status: "archived" }]}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Name *"), { target: { value: "Back Squat" } });
    expect(screen.getByText(/already exists \(archived\)/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Category *"), { target: { value: "resistance" } });
    fireEvent.change(screen.getByLabelText("Muscle group *"), { target: { value: "quads" } });
    fireEvent.change(screen.getByLabelText("Instructions / key points *"), { target: { value: "x" } });
    expect(screen.getByRole("button", { name: "Add to library" })).toBeDisabled();
  });
});

describe("LibraryExerciseForm — archived exercise", () => {
  it("opens fully read-only, with no save button", () => {
    render(<LibraryExerciseForm mode="edit" exercise={exercise({ status: "archived", isArchived: true })} onSaved={vi.fn()} />);
    expect(screen.getByText(/read-only/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Category *")).toBeDisabled();
  });

  it("never offers to change the name, even when editing a live exercise", () => {
    render(<LibraryExerciseForm mode="edit" exercise={exercise()} onSaved={vi.fn()} />);
    expect(screen.queryByLabelText("Name *")).not.toBeInTheDocument();
    expect(screen.getByText("Back Squat")).toBeInTheDocument();
  });
});

describe("LibraryExerciseForm — live type preview", () => {
  it("warns before a category is chosen, and updates live once one is", () => {
    render(<LibraryExerciseForm mode="create" onSaved={vi.fn()} />);
    expect(screen.getByText(/Not used in generated programs/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Category *"), { target: { value: "resistance" } });
    expect(screen.getByText("Weights")).toBeInTheDocument();
    expect(screen.queryByText(/Not used in generated programs/)).not.toBeInTheDocument();
  });
});
