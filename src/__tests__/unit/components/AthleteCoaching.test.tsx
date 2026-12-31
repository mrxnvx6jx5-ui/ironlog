import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AthleteCoaching, { type Payload } from "@/components/app/AthleteCoaching";

/**
 * docs/admin-ui.md: usual exercise types on the athlete detail screen —
 * "Weights (default)" when none are saved, labels (not raw ids) when they are,
 * and "sessions per week" wording matching the rest of the app.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/admin/coaching/u1" }));

afterEach(cleanup);

function payload(resolved: Partial<Payload["resolved"]>): Payload {
  return {
    userId: "u1",
    email: "athlete@example.com",
    hasPreferences: true,
    resolved: { daysPerWeek: 4, sessionLengthMin: 60, ...resolved },
    overrides: {},
    blocks: [],
  };
}

describe("AthleteCoaching — usual exercise types", () => {
  it("shows 'Weights (default)' when none are saved", () => {
    render(<AthleteCoaching data={payload({ trainingTypes: null })} loading={false} error={null} heading="Athlete" />);
    expect(screen.getByText("Weights (default)")).toBeInTheDocument();
  });

  it("shows the saved types by label, and the app's 'sessions per week' wording", () => {
    render(<AthleteCoaching data={payload({ trainingTypes: ["yoga", "mobility"] })} loading={false} error={null} heading="Athlete" />);
    expect(screen.getByText("Yoga, Mobility")).toBeInTheDocument();
    expect(screen.getByText("Sessions per week")).toBeInTheDocument();
  });
});
