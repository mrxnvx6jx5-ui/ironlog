import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HistoryPage from "@/app/(dashboard)/history/page";

/**
 * A real incident: GET /api/history 500ing (a missing database column) made
 * every workout look deleted, because a failed load silently rendered the
 * same empty calendar as "no history yet" — no error shown anywhere.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/history",
}));

afterEach(() => vi.unstubAllGlobals());

describe("HistoryPage", () => {
  it("shows an error notice when the history load fails, instead of silently rendering empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({ error: "Internal server error" }) }),
    );

    render(<HistoryPage />);

    await screen.findByText("Could not load your history.");
  });

  it("loads normally when the request succeeds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ workouts: [] }) }),
    );

    render(<HistoryPage />);

    await screen.findByText("Workout history");
    expect(screen.queryByText("Could not load your history.")).not.toBeInTheDocument();
  });
});
