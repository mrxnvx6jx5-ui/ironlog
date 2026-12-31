import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminConsole from "@/app/(admin)/admin/AdminConsole";

/**
 * docs/admin-ui.md finding #12: the delete dialog names the account and stays
 * disabled until the typed email matches exactly, and an admin can't even
 * open the dialog on their own row.
 */

const SIGNED_IN_AS = { id: "admin-1" };
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: SIGNED_IN_AS }) }));

const USERS = [
  { id: "admin-1", email: "admin@example.com", createdAt: "2026-01-01T00:00:00.000Z", lastSignInAt: null, onboardingCompletedAt: null, primaryGoal: null, experienceLevel: null },
  { id: "athlete-1", email: "athlete@example.com", createdAt: "2026-01-01T00:00:00.000Z", lastSignInAt: null, onboardingCompletedAt: null, primaryGoal: null, experienceLevel: null },
];

function stubFetch(deleteResult: { ok: boolean; status?: number; body?: unknown } = { ok: true }) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "DELETE") {
      return Promise.resolve({
        ok: deleteResult.ok, status: deleteResult.status ?? (deleteResult.ok ? 200 : 500),
        json: () => Promise.resolve(deleteResult.body ?? {}),
      } as Response);
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ users: USERS }) } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** docs/admin-ui.md Step 3: "Below 640px, tables become stacked rows... Wider
 *  screens keep the table." `useMediaQuery` reads `window.matchMedia`. */
function stubMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

describe("AdminConsole — delete safeguards", () => {
  it("shows no Delete control for the signed-in admin's own row", async () => {
    stubFetch();
    render(<AdminConsole />);
    await screen.findByText("admin@example.com");
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1); // only the other athlete's row
  });

  it("keeps the delete button disabled until the typed email matches exactly", async () => {
    stubFetch();
    render(<AdminConsole />);
    await screen.findByText("athlete@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    const confirmButton = screen.getByRole("button", { name: "Delete account" });
    expect(confirmButton).toBeDisabled();

    const emailField = screen.getByPlaceholderText("athlete@example.com");
    fireEvent.change(emailField, { target: { value: "athlete@exampl" } });
    expect(confirmButton).toBeDisabled();

    fireEvent.change(emailField, { target: { value: "athlete@example.com" } });
    expect(confirmButton).not.toBeDisabled();
  });

  it("removes the row once the delete succeeds", async () => {
    stubFetch({ ok: true });
    render(<AdminConsole />);
    await screen.findByText("athlete@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.change(screen.getByPlaceholderText("athlete@example.com"), { target: { value: "athlete@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    await waitFor(() => expect(screen.queryByText("athlete@example.com")).not.toBeInTheDocument());
  });

  it("shows the error and allows retrying on the same button after a failed delete", async () => {
    stubFetch({ ok: false, body: { error: "Could not remove the training data." } });
    render(<AdminConsole />);
    await screen.findByText("athlete@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.change(screen.getByPlaceholderText("athlete@example.com"), { target: { value: "athlete@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));

    expect(await screen.findByText("Could not remove the training data.")).toBeInTheDocument();
    // The row is still there — a failure must not look like a success.
    expect(screen.getByText("athlete@example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete account" })).not.toBeDisabled();
  });
});

describe("AdminConsole — table vs. stacked rows", () => {
  it("keeps the table at 640px and wider", async () => {
    stubMatchMedia(false);
    stubFetch();
    render(<AdminConsole />);
    await screen.findByText("athlete@example.com");
    expect(screen.getByText("Email")).toBeInTheDocument(); // the table's column header
  });

  it("shows stacked rows (name, status, main details) below 640px", async () => {
    stubMatchMedia(true);
    stubFetch();
    render(<AdminConsole />);
    await screen.findByText("athlete@example.com");
    expect(screen.queryByText("Email")).not.toBeInTheDocument(); // no column header in the stacked layout
    expect(screen.getAllByText(/INCOMPLETE/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/LAST SIGN-IN: NEVER/).length).toBeGreaterThan(0);
  });
});
