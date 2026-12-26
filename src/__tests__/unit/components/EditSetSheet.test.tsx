import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EditSetSheet, { type EditSetSheetSet } from "@/components/app/history/EditSetSheet";
import type { FlaggedSet } from "@/lib/history/anomalies";

const SET: EditSetSheetSet = {
  id: "s1",
  setNumber: 2,
  reps: 5,
  load: 1000,
  originalLoad: null,
  loadConfirmedAt: null,
};

const FLAG: FlaggedSet = {
  id: "s1",
  workoutId: "w1",
  date: "2026-01-01T00:00:00.000Z",
  exerciseName: "Bench Press",
  setNumber: 2,
  reps: 5,
  load: 1000,
  // epley1RM(100, 5), rounded — so converting it back recovers the 100 kg
  // this set's baseline actually represents (see edit-preview.ts).
  baseline: 116.7,
  kind: "reps",
  rule: "nearby-sessions",
  direction: "high",
  suggestion: { load: 100, reason: "extra-digit" },
};

const onClose = vi.fn();
const onSaved = vi.fn();

function renderSheet(over: Partial<React.ComponentProps<typeof EditSetSheet>> = {}) {
  return render(
    <EditSetSheet
      exerciseName="Bench Press"
      date="2026-01-01T00:00:00.000Z"
      workoutId="w1"
      set={SET}
      flag={null}
      batchCandidates={[]}
      heaviestLoad={1000}
      allLoads={[{ id: "s1", load: 1000 }, { id: "other", load: 100 }]}
      onClose={onClose}
      onSaved={onSaved}
      {...over}
    />,
  );
}

function okFetch(body: unknown = { sets: [] }) {
  return vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(body) });
}

beforeEach(() => {
  onClose.mockClear();
  onSaved.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("EditSetSheet — basics", () => {
  it("shows the exercise, date, set number and reps", () => {
    renderSheet();
    expect(screen.getByText("Bench Press")).toBeInTheDocument();
    expect(screen.getByText(/SET 2/)).toBeInTheDocument();
    expect(screen.getByText(/5 REPS/)).toBeInTheDocument();
  });

  it("is a labelled, modal dialog", () => {
    renderSheet();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("heading", { name: "Bench Press" })).toBeInTheDocument();
  });

  it("closes on Escape", () => {
    renderSheet();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("closes on Cancel", () => {
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("EditSetSheet — unflagged edit", () => {
  it("shows no flagged notice, suggestion button or confirm action", () => {
    renderSheet();
    expect(screen.queryByText(/is about/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Use .* kg$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "This weight is right" })).not.toBeInTheDocument();
  });

  it("disables Save until the value actually changes", () => {
    renderSheet();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "105" } });
    expect(save).toBeEnabled();
  });

  it("shows the before/after preview once the value changes", () => {
    renderSheet();
    expect(screen.queryByText(/kg to .* kg/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "100" } });
    // Correcting the only 1000-kg set to 100 moves the all-time heaviest too.
    expect(screen.getByText("1000 kg to 100 kg. Heaviest: 1000 kg to 100 kg.")).toBeInTheDocument();
  });

  it("saves with the correct action, ids and loads", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderSheet();
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/workouts/w1/sets",
      expect.objectContaining({ method: "PATCH" }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ action: "correct", setIds: ["s1"], expectedLoad: 1000, newLoad: 100 });
  });
});

describe("EditSetSheet — flagged edit with a suggestion", () => {
  it("explains why it's flagged and offers the suggestion", () => {
    renderSheet({ flag: FLAG });
    expect(screen.getByText("1000 kg is about 10 times your usual weight for this exercise.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use 100 kg" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "This weight is right" })).toBeInTheDocument();
  });

  it("clicking the suggestion fills the field without saving", () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderSheet({ flag: FLAG });
    fireEvent.click(screen.getByRole("button", { name: "Use 100 kg" }));
    expect(screen.getByLabelText("Weight")).toHaveValue("100");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("confirming the flagged value as correct saves a confirm action", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderSheet({ flag: FLAG });
    fireEvent.click(screen.getByRole("button", { name: "This weight is right" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ action: "confirm", setIds: ["s1"], expectedLoad: 1000 });
  });
});

describe("EditSetSheet — changing several sets at once", () => {
  const candidates = [{ id: "s2", setNumber: 3 }, { id: "s3", setNumber: 4 }];

  it("offers the batch option, off by default", () => {
    renderSheet({ batchCandidates: candidates });
    const checkbox = screen.getByRole("checkbox", { name: /Also change the 2 other sets logged at 1000 kg/ });
    expect(checkbox).not.toBeChecked();
  });

  it("includes every candidate id only once it's switched on", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderSheet({ batchCandidates: candidates });
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Also change/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.setIds.sort()).toEqual(["s1", "s2", "s3"]);
  });
});

describe("EditSetSheet — restoring a corrected set", () => {
  const corrected: EditSetSheetSet = { ...SET, load: 100, originalLoad: 1000 };

  it("shows Restore original only when the set has one", () => {
    renderSheet();
    expect(screen.queryByRole("button", { name: "Restore original" })).not.toBeInTheDocument();

    renderSheet({ set: corrected });
    expect(screen.getByRole("button", { name: "Restore original" })).toBeInTheDocument();
  });

  it("restores to the original value", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderSheet({ set: corrected });
    fireEvent.click(screen.getByRole("button", { name: "Restore original" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ action: "restore", setId: "s1", expectedLoad: 100 });
  });
});

describe("EditSetSheet — failure handling", () => {
  it("a 409 shows the stale message, keeps the typed value, and doesn't call onSaved", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 409, json: () => Promise.resolve({}) }));
    renderSheet();
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("This set has changed since you opened it. Reload and try again.");
    expect(screen.getByLabelText("Weight")).toHaveValue("100");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("a failed save shows the server's message and keeps the typed value", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ error: "Could not save. Check your connection and try again." }),
      }),
    );
    renderSheet();
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Could not save. Check your connection and try again.");
    expect(screen.getByLabelText("Weight")).toHaveValue("100");
    expect(onSaved).not.toHaveBeenCalled();
  });
});
