import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RoundTimer from "@/components/app/RoundTimer";

/**
 * The round timer's usability surface.
 *
 * The interesting assertions are the ones a screenshot would not catch: that a
 * config field can be emptied and retyped without selecting the number first
 * (clamping on every keystroke used to make that impossible), and that a
 * stopped clock says so — the phase colour is the only status indicator this
 * design system allows, so "paused" has to change what is on screen.
 */

vi.mock("@/lib/sound", () => ({
  primeAudio: vi.fn(), playRestEnd: vi.fn(), playRestStart: vi.fn(), playRoundEnd: vi.fn(),
}));
vi.mock("@/lib/useWakeLock", () => ({ useWakeLock: vi.fn() }));

const CFG = { work: 30, rest: 15, sets: 3, rounds: 3, roundRest: 60 };

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
// One second per act(): the tick reads the state through a ref that only
// refreshes when React flushes its effects, so a single big jump would replay
// the same second over and over.
const advance = (seconds: number) => {
  for (let i = 0; i < seconds; i++) act(() => { vi.advanceTimersByTime(1000); });
};

describe("RoundTimer config fields", () => {
  it("lets a field be emptied and retyped without selecting the number", () => {
    render(<RoundTimer initial={CFG} />);
    const work = field("Work (s)");
    // Backspacing to empty used to snap the value back to the minimum.
    fireEvent.change(work, { target: { value: "" } });
    expect(work.value).toBe("");
    fireEvent.change(work, { target: { value: "4" } });
    fireEvent.change(work, { target: { value: "45" } });
    fireEvent.blur(work);
    expect(work.value).toBe("45");
  });

  it("restores the previous value when a field is left empty", () => {
    render(<RoundTimer initial={CFG} />);
    const rounds = field("Rounds");
    fireEvent.change(rounds, { target: { value: "" } });
    fireEvent.blur(rounds);
    expect(rounds.value).toBe("3");
  });

  it("applies the minimum on blur, not mid-type", () => {
    render(<RoundTimer initial={CFG} />);
    const work = field("Work (s)");
    fireEvent.change(work, { target: { value: "" } });
    fireEvent.change(work, { target: { value: "2" } }); // below the 5s floor
    expect(work.value).toBe("2");
    fireEvent.blur(work);
    expect(work.value).toBe("5");
  });

  it("clamps to the ceiling", () => {
    render(<RoundTimer initial={CFG} />);
    const rounds = field("Rounds");
    fireEvent.change(rounds, { target: { value: "99" } });
    fireEvent.blur(rounds);
    expect(rounds.value).toBe("50");
  });

  it("steps a value without any typing", () => {
    render(<RoundTimer initial={CFG} />);
    fireEvent.click(screen.getByRole("button", { name: "Increase Work (s)" }));
    expect(field("Work (s)").value).toBe("35");
    fireEvent.click(screen.getByRole("button", { name: "Decrease Work (s)" }));
    fireEvent.click(screen.getByRole("button", { name: "Decrease Work (s)" }));
    expect(field("Work (s)").value).toBe("25");
  });

  it("disables the step button at the limit", () => {
    render(<RoundTimer initial={{ ...CFG, rest: 0 }} />);
    expect(screen.getByRole("button", { name: "Decrease Rest (s)" })).toBeDisabled();
  });

  it("restores the defaults in one tap", () => {
    render(<RoundTimer initial={{ ...CFG, work: 90, rounds: 12 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Restore defaults" }));
    expect(field("Work (s)").value).toBe("30");
    expect(field("Rounds").value).toBe("3");
  });

  it("stays editable while paused, and locks while running", () => {
    render(<RoundTimer initial={CFG} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(field("Work (s)")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(field("Work (s)")).not.toBeDisabled();
  });
});

describe("RoundTimer session readout", () => {
  it("shows the total run time before it starts", () => {
    render(<RoundTimer initial={CFG} />);
    // 3 rounds × (3×30 + 2×15) + 2×60 = 480s.
    expect(screen.getByText(/8:00 total/)).toBeInTheDocument();
    expect(screen.getByText("0% COMPLETE")).toBeInTheDocument();
    expect(screen.getByText("8:00 LEFT OF 8:00")).toBeInTheDocument();
  });

  it("tracks percent complete and time left as it runs", () => {
    render(<RoundTimer initial={CFG} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    advance(48); // 48/480
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "10");
    expect(screen.getByText("10% COMPLETE")).toBeInTheDocument();
    expect(screen.getByText("7:12 LEFT OF 8:00")).toBeInTheDocument();
  });

  it("recomputes the total when the config changes", () => {
    render(<RoundTimer initial={CFG} />);
    fireEvent.change(field("Rounds"), { target: { value: "1" } });
    fireEvent.blur(field("Rounds"));
    expect(screen.getByText(/2:00 total/)).toBeInTheDocument();
  });
});

describe("RoundTimer phase signalling", () => {
  const panel = () => screen.getByText(/WORK|REST|PAUSED|READY|DONE|ROUND REST/).parentElement!;

  it("colours work, rest and pause differently", () => {
    render(<RoundTimer initial={{ work: 5, rest: 10, sets: 2, rounds: 2, roundRest: 20 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByText("WORK")).toBeInTheDocument();
    const work = panel().style.background;

    advance(5); // into the between-set rest
    expect(screen.getByText("REST")).toBeInTheDocument();
    const rest = panel().style.background;
    expect(rest).not.toBe(work);

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByText("PAUSED")).toBeInTheDocument();
    const paused = panel().style.background;
    expect(paused).not.toBe(rest);
    expect(paused).not.toBe(work);
  });

  it("keeps its place through a pause and resume", () => {
    render(<RoundTimer initial={CFG} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    advance(10);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByText("0:20")).toBeInTheDocument();
    advance(30); // a paused clock does not move
    expect(screen.getByText("0:20")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    advance(5);
    expect(screen.getByText("0:15")).toBeInTheDocument();
  });
});

describe("RoundTimer round-progress boxes", () => {
  it("shows zero completed against the fixed total before anything has run", () => {
    render(<RoundTimer initial={{ work: 5, rest: 0, sets: 1, rounds: 3, roundRest: 0 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByRole("group", { name: "completed rounds 0" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "total rounds 3" })).toBeInTheDocument();
  });

  it("advances the completed box as each round finishes, total never changing", () => {
    render(<RoundTimer initial={{ work: 5, rest: 0, sets: 1, rounds: 3, roundRest: 0 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    advance(5); // round 1 finishes, round 2 starts
    expect(screen.getByRole("group", { name: "completed rounds 1" })).toBeInTheDocument();
    advance(5); // round 2 finishes, round 3 starts
    expect(screen.getByRole("group", { name: "completed rounds 2" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "total rounds 3" })).toBeInTheDocument();
  });

  it("reads every round as completed once the whole timer is done", () => {
    render(<RoundTimer initial={{ work: 5, rest: 0, sets: 1, rounds: 2, roundRest: 0 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    advance(10); // both rounds' work, nothing in between
    expect(screen.getByText("DONE")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "completed rounds 2" })).toBeInTheDocument();
  });
});

describe("RoundTimer set-progress boxes", () => {
  // Needs sets > 1 and a real between-set rest to show the lag; 1-set-per-
  // round configs above never exercise this box's interesting case.
  const cfg = { work: 5, rest: 3, sets: 2, rounds: 2, roundRest: 10 };

  it("shows zero sets done against the round's total before anything has run", () => {
    render(<RoundTimer initial={cfg} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByRole("group", { name: "completed sets 0" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "total sets 2" })).toBeInTheDocument();
  });

  it("doesn't credit a set until its own rest also ends, same lag as the round box", () => {
    render(<RoundTimer initial={cfg} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    advance(5); // set 1's work ends; now resting — not credited yet
    expect(screen.getByRole("group", { name: "completed sets 0" })).toBeInTheDocument();
    advance(3); // rest ends, set 2 begins — set 1 now counted
    expect(screen.getByRole("group", { name: "completed sets 1" })).toBeInTheDocument();
  });

  it("reads the full count once the round's sets are all done, then resets for the next round", () => {
    render(<RoundTimer initial={cfg} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    advance(13); // set 1 (work+rest) then set 2's work — round 1 fully worked
    expect(screen.getByRole("group", { name: "completed sets 2" })).toBeInTheDocument();
    advance(10); // the round gap elapses; round 2's set 1 begins
    expect(screen.getByRole("group", { name: "completed sets 0" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "total sets 2" })).toBeInTheDocument();
  });
});
