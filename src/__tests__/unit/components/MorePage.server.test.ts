// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

/**
 * docs/admin-ui.md Step 3: /more's Admin row is "decided on the server" —
 * this is the half MorePage.test.tsx can't reach, since it only renders the
 * client component with an already-decided `isAdmin` prop.
 */

let isAllowlisted = false;
vi.mock("@/lib/admin/auth", () => ({ getAdminStatus: () => Promise.resolve({ user: null, isAllowlisted }) }));

const MorePage = (await import("@/app/(dashboard)/more/page")).default;

describe("MorePage (server)", () => {
  it("passes a non-admin's real status through as isAdmin: false", async () => {
    isAllowlisted = false;
    const element = await MorePage();
    expect(element.props.isAdmin).toBe(false);
  });

  it("passes an admin's status through as isAdmin: true", async () => {
    isAllowlisted = true;
    const element = await MorePage();
    expect(element.props.isAdmin).toBe(true);
  });
});
