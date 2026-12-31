"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * docs/admin-ui.md Step 3, finding #15: every admin screen used to carry its
 * own ad hoc set of links — no two screens agreed on what the others were,
 * there was no marker for which one you were on, and no consistent way back
 * to the app. One header, mounted at the top of every admin screen (sign-in
 * and "No admin access" excluded — there's nothing to navigate to yet).
 *
 * Primary/secondary split rather than five-plus equal links: "Primary
 * athlete sits under Coaching. Rules sits under Malvern FC" — the secondary
 * row only appears while that primary section is current, so the admin isn't
 * shown a destination that has no meaning outside it.
 *
 * Styled like BottomNav (weight + background wash marks "current", never
 * colour alone) rather than ds's Link, which is an inline text link, not a
 * nav bar item.
 */

type NavItem = { label: string; href: string };

const PRIMARY: Array<NavItem & { isCurrent: (path: string) => boolean }> = [
  { label: "Users", href: "/admin", isCurrent: (p) => p === "/admin" },
  { label: "Library", href: "/admin/library", isCurrent: (p) => p.startsWith("/admin/library") },
  { label: "Coaching", href: "/admin/coaching", isCurrent: (p) => p.startsWith("/admin/coaching") },
  { label: "Malvern FC", href: "/admin/malvern-fc", isCurrent: (p) => p.startsWith("/admin/malvern-fc") },
];

const SECONDARY: Record<string, Array<NavItem & { isCurrent: (path: string) => boolean }>> = {
  "/admin/coaching": [
    { label: "All athletes", href: "/admin/coaching", isCurrent: (p) => p === "/admin/coaching" },
    { label: "Primary athlete", href: "/admin/coaching/hamish", isCurrent: (p) => p === "/admin/coaching/hamish" },
  ],
  "/admin/malvern-fc": [
    { label: "This week's session", href: "/admin/malvern-fc", isCurrent: (p) => p === "/admin/malvern-fc" },
    { label: "Generation rules", href: "/admin/malvern-fc/rules", isCurrent: (p) => p === "/admin/malvern-fc/rules" },
  ],
};

function NavLink({ item, active, compact }: { item: NavItem; active: boolean; compact?: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        minHeight: "48px",
        padding: compact ? "6px 12px" : "8px 14px",
        fontFamily: "var(--font-body)",
        fontSize: compact ? "13px" : "var(--text-label-size)",
        fontWeight: active ? 700 : 500,
        color: active ? "var(--color-text-primary)" : "var(--color-text-secondary)",
        background: active ? "var(--color-wash-accent)" : "transparent",
        borderRadius: "var(--radius-sm)",
        textDecoration: "none",
        transition: "var(--transition-colors)",
        whiteSpace: "nowrap",
      }}
    >
      {item.label}
    </Link>
  );
}

export default function AdminHeader() {
  const pathname = usePathname() ?? "";
  const activePrimary = PRIMARY.find((item) => item.isCurrent(pathname));
  const secondary = activePrimary ? SECONDARY[activePrimary.href] : undefined;

  return (
    <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)" }}>
      <nav
        aria-label="Admin"
        style={{
          display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px",
          maxWidth: "1000px", margin: "0 auto", padding: "var(--space-2) var(--space-4)",
        }}
      >
        {PRIMARY.map((item) => (
          <NavLink key={item.href} item={item} active={item.isCurrent(pathname)} />
        ))}
        <span style={{ flex: 1, minWidth: "8px" }} />
        <NavLink item={{ label: "Back to app", href: "/today" }} active={false} />
      </nav>
      {secondary && (
        <nav
          aria-label={`${activePrimary!.label} section`}
          style={{ display: "flex", flexWrap: "wrap", gap: "2px", maxWidth: "1000px", margin: "0 auto", padding: "0 var(--space-4) var(--space-2)" }}
        >
          {secondary.map((item) => (
            <NavLink key={item.href} item={item} active={item.isCurrent(pathname)} compact />
          ))}
        </nav>
      )}
    </div>
  );
}
