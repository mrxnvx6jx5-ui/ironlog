import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminHeader from "@/components/app/admin/AdminHeader";

/**
 * docs/admin-ui.md Step 3: one shared admin header — Users, Library,
 * Coaching, Malvern FC, Back to app — marking the current page, with
 * "Primary athlete" nested under Coaching and "Generation rules" under
 * Malvern FC only while that section is current.
 */

let pathname = "/admin";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

afterEach(() => {
  cleanup();
});

describe("AdminHeader — primary navigation", () => {
  it("marks Users current on /admin, with no secondary row", () => {
    pathname = "/admin";
    render(<AdminHeader />);
    expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Library" })).not.toHaveAttribute("aria-current");
    expect(screen.queryByText("Primary athlete")).not.toBeInTheDocument();
    expect(screen.queryByText("Generation rules")).not.toBeInTheDocument();
  });

  it("marks Library current for the edit screen too", () => {
    pathname = "/admin/library/11111111-1111-4111-8111-111111111111";
    render(<AdminHeader />);
    expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  });

  it("always offers a way back to the app", () => {
    pathname = "/admin";
    render(<AdminHeader />);
    expect(screen.getByRole("link", { name: "Back to app" })).toHaveAttribute("href", "/today");
  });
});

describe("AdminHeader — Primary athlete sits under Coaching", () => {
  it("shows the secondary row only on a coaching page, marking the right one current", () => {
    pathname = "/admin/coaching/hamish";
    render(<AdminHeader />);
    expect(screen.getByRole("link", { name: "Coaching" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Primary athlete" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "All athletes" })).not.toHaveAttribute("aria-current");
  });

  it("marks neither secondary link current for a specific other athlete", () => {
    pathname = "/admin/coaching/user_other";
    render(<AdminHeader />);
    expect(screen.getByRole("link", { name: "Coaching" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "All athletes" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Primary athlete" })).not.toHaveAttribute("aria-current");
  });
});

describe("AdminHeader — Rules sits under Malvern FC", () => {
  it("shows the secondary row only on a Malvern FC page", () => {
    pathname = "/admin/malvern-fc/rules";
    render(<AdminHeader />);
    expect(screen.getByRole("link", { name: "Malvern FC" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Generation rules" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "This week's session" })).not.toHaveAttribute("aria-current");
  });

  it("hides the secondary row entirely outside Coaching/Malvern FC", () => {
    pathname = "/admin/library";
    render(<AdminHeader />);
    expect(screen.queryByText("Primary athlete")).not.toBeInTheDocument();
    expect(screen.queryByText("Generation rules")).not.toBeInTheDocument();
  });
});
