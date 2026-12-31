import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MorePageClient from "@/app/(dashboard)/more/MorePageClient";

/**
 * docs/admin-ui.md Step 3: "Add an Admin row to /more for admins only,
 * decided on the server... Hiding it is a convenience." This covers the
 * client half — the row renders purely off the `isAdmin` prop the server
 * page passes in; MorePage.server.test.ts covers that the server page
 * actually decides it with getAdminStatus().
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/more" }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ user: { primaryEmailAddress: { emailAddress: "athlete@example.com" } } }),
  useClerk: () => ({ signOut: vi.fn() }),
}));

afterEach(cleanup);

describe("MorePageClient — Admin row", () => {
  it("never shows the Admin row for a non-admin", () => {
    render(<MorePageClient isAdmin={false} />);
    expect(screen.queryByRole("button", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("shows the Admin row for an admin", () => {
    render(<MorePageClient isAdmin={true} />);
    expect(screen.getByRole("button", { name: "Admin" })).toBeInTheDocument();
  });
});
