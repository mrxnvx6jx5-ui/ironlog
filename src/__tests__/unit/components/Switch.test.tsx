import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "@/components/ds/Switch";

/**
 * The toggle behind travel mode.
 *
 * It looks like the iOS airplane-mode switch, which is the point — but looking
 * like one is the easy half. These assert the half that a styled <div> would
 * quietly fail: it announces itself as a switch with a state, it is reachable
 * and operable from the keyboard, and it reports the state it is moving *to*.
 */

describe("Switch", () => {
  it("exposes itself as a switch with its state", () => {
    render(<Switch checked={false} onChange={() => {}} label="Travel mode" />);
    const toggle = screen.getByRole("switch", { name: "Travel mode" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("reports being on", () => {
    render(<Switch checked onChange={() => {}} label="Travel mode" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("asks for the state it is moving to, in both directions", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch checked={false} onChange={onChange} label="Travel mode" />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenLastCalledWith(true);

    rerender(<Switch checked onChange={onChange} label="Travel mode" />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("is a real button, so the keyboard reaches it", () => {
    render(<Switch checked={false} onChange={() => {}} label="Travel mode" />);
    const toggle = screen.getByRole("switch");
    expect(toggle.tagName).toBe("BUTTON");
    // type="button" so it can sit inside a form without submitting it.
    expect(toggle).toHaveAttribute("type", "button");
    toggle.focus();
    expect(toggle).toHaveFocus();
  });

  it("points at the hint explaining what flipping it does", () => {
    render(
      <>
        <Switch checked={false} onChange={() => {}} label="Travel mode" describedBy="hint" />
        <p id="hint">Swap exercises for ones you can do.</p>
      </>,
    );
    expect(screen.getByRole("switch")).toHaveAccessibleDescription("Swap exercises for ones you can do.");
  });

  it("does not fire while disabled", () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onChange={onChange} label="Travel mode" disabled />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
