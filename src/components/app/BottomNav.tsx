"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * docs/ui-refactor.md, "Navigation":
 *
 *   Add a labelled bottom navigation bar on phones: Today, Calendar, History,
 *   More. "More" holds everything else in the current menu. Nothing gets
 *   lost.
 *
 * Fixes #8 (ten destinations behind a 34px avatar, nothing shows where you
 * are): four destinations, always visible, with `aria-current` marking the
 * one you're on. Rendered as a sibling inside AppHeader, which already mounts
 * on every screen this bar belongs on and only those — never on /log (the
 * workout bar owns that space) or /generate, and never on login or
 * onboarding, none of which render AppHeader.
 *
 * Text labels only — RI Digital defines no icon set — and the "current"
 * state is carried by weight and a wash, not colour alone, the same rule
 * the set row's done state follows.
 *
 * Real links (`<Link>`), not a click handler, so Back and iOS edge-swipe work
 * and the current destination survives a refresh.
 *
 * Reserves its own real height as `padding-bottom` on `<body>`, the same
 * "report the real height, don't guess a constant" approach as
 * WorkoutBottomBar (#6) — this is the one bar mounted on 20+ otherwise
 * unrelated pages, so the alternative was editing every one of them. The same
 * height is also published as `--bottom-nav-height` on the root element, for
 * the few pages (Preferences, Freestyle) that have their own fixed bottom bar
 * — they anchor to `bottom: var(--bottom-nav-height, 0px)` instead of `0` so
 * the two bars stack instead of overlapping.
 */
const DESTINATIONS: { href: string; label: string; current: (path: string) => boolean }[] = [
  { href: "/today", label: "Today", current: (p) => p === "/today" },
  { href: "/programs", label: "Calendar", current: (p) => p === "/programs" || p.startsWith("/programs/") },
  { href: "/history", label: "History", current: (p) => p.startsWith("/history") },
  { href: "/more", label: "More", current: (p) => p === "/more" },
];

export default function BottomNav() {
  const pathname = usePathname() ?? "";
  const ref = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const report = () => {
      const height = `${el.offsetHeight}px`;
      document.body.style.paddingBottom = height;
      document.documentElement.style.setProperty("--bottom-nav-height", height);
    };
    report();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Nothing left to clear once this unmounts — e.g. navigating to /log.
  useEffect(() => () => {
    document.body.style.paddingBottom = "";
    document.documentElement.style.setProperty("--bottom-nav-height", "0px");
  }, []);

  return (
    <nav
      ref={ref}
      aria-label="Primary"
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 20,
        display: "flex",
        background: "var(--color-bg-page)",
        borderTop: "var(--border-hairline)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {DESTINATIONS.map((d) => {
        const isCurrent = d.current(pathname);
        return (
          <Link
            key={d.href}
            href={d.href}
            aria-current={isCurrent ? "page" : undefined}
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "56px",
              padding: "8px 4px",
              fontFamily: "var(--font-body)",
              fontSize: "var(--text-label-size)",
              fontWeight: isCurrent ? 700 : 500,
              color: isCurrent ? "var(--color-text-primary)" : "var(--color-text-secondary)",
              background: isCurrent ? "var(--color-wash-accent)" : "transparent",
              textDecoration: "none",
              transition: "var(--transition-colors)",
            }}
          >
            {d.label}
          </Link>
        );
      })}
    </nav>
  );
}
