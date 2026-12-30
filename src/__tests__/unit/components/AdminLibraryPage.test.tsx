import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminLibraryPage from "@/app/(admin)/admin/library/page";

/**
 * docs/admin-ui.md Step 2: the library list — status tabs with their own
 * counts and actions, searching by a pre-overhaul name, flagging an
 * available exercise that counts toward no training type.
 */

const AVAILABLE = {
  id: "ex-1", name: "Back Squat", category: "resistance", muscleGroup: "quads", equipment: "barbell",
  instructions: "x", videoUrl: null, isActive: true, isArchived: false, status: "available",
  types: ["weights"], disciplines: [], source: "github", previousName: null, cues: null, commonMistake: null, hasArtwork: false,
};
const RENAMED = {
  ...AVAILABLE, id: "ex-2", name: "Barbell Hip Thrust", previousName: "Hip Thrust (Barbell)",
};
const NO_TYPE = {
  ...AVAILABLE, id: "ex-3", name: "Mystery Move", category: "unknown-category", types: [],
};
const ARCHIVED = {
  ...AVAILABLE, id: "ex-4", name: "Old Bench Press", status: "archived", isArchived: true,
};
const INACTIVE = {
  ...AVAILABLE, id: "ex-5", name: "Retired Curl", status: "inactive", isActive: false,
};

const ALL = [AVAILABLE, RENAMED, NO_TYPE, ARCHIVED, INACTIVE];

function stubFetch(exercises = ALL, patchResult?: { ok: boolean; body?: unknown }) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.includes("/suggestions")) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ suggestions: [] }) } as Response);
    if (method === "PATCH") {
      const body = JSON.parse(init!.body as string);
      if (patchResult && !patchResult.ok) {
        return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve(patchResult.body ?? {}) } as Response);
      }
      const target = exercises.find((e) => e.id === body.id)!;
      const updated = { ...target, isActive: body.isActive, status: body.isActive ? "available" : "inactive" };
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(updated) } as Response);
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ exercises }) } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe("AdminLibraryPage — status and counts", () => {
  it("shows Available by default, with a count per status", async () => {
    stubFetch();
    render(<AdminLibraryPage />);
    await screen.findByText("Back Squat");
    expect(screen.getByRole("button", { name: "Available (3)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Inactive (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archived (1)" })).toBeInTheDocument();
    // Archived/inactive rows aren't shown under the Available tab.
    expect(screen.queryByText("Old Bench Press")).not.toBeInTheDocument();
    expect(screen.queryByText("Retired Curl")).not.toBeInTheDocument();
  });

  it("archived exercises show no activate/deactivate action", async () => {
    stubFetch();
    render(<AdminLibraryPage />);
    await screen.findByText("Back Squat");
    fireEvent.click(screen.getByRole("button", { name: "Archived (1)" }));
    await screen.findByText("Old Bench Press");
    expect(screen.queryByRole("button", { name: /Deactivate|Activate/ })).not.toBeInTheDocument();
    expect(screen.getByText("Archived")).toBeInTheDocument();
  });

  it("deactivates an available exercise after confirming", async () => {
    stubFetch();
    render(<AdminLibraryPage />);
    await screen.findByText("Back Squat");
    fireEvent.click(screen.getByRole("button", { name: "Deactivate Back Squat" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm deactivate" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Inactive (2)" })).toBeInTheDocument());
  });

  it("shows an error, not silence, when the status action fails", async () => {
    stubFetch(ALL, { ok: false, body: { error: "Could not deactivate Back Squat." } });
    render(<AdminLibraryPage />);
    await screen.findByText("Back Squat");
    fireEvent.click(screen.getByRole("button", { name: "Deactivate Back Squat" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm deactivate" }));
    expect(await screen.findByText("Could not deactivate Back Squat.")).toBeInTheDocument();
  });
});

describe("AdminLibraryPage — search", () => {
  it("finds an exercise by the name it had before the overhaul", async () => {
    stubFetch();
    render(<AdminLibraryPage />);
    await screen.findByText("Back Squat");
    fireEvent.change(screen.getByPlaceholderText("Search name (including old names)…"), { target: { value: "Hip Thrust (Barbell)" } });
    expect(await screen.findByText("Barbell Hip Thrust")).toBeInTheDocument();
    expect(screen.queryByText("Back Squat")).not.toBeInTheDocument();
  });
});

describe("AdminLibraryPage — no matching type", () => {
  it("flags an available exercise that counts toward no training type", async () => {
    stubFetch();
    render(<AdminLibraryPage />);
    await screen.findByText("Mystery Move");
    expect(screen.getByText("Not used in generated programs")).toBeInTheDocument();
  });
});
