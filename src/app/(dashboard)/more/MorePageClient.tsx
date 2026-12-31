"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useUser, useClerk } from "@clerk/nextjs";
import AppHeader from "@/components/app/AppHeader";
import { eyebrow } from "@/components/ds/text";

/**
 * Everything that used to live behind AppHeader's profile menu (problem #8)
 * plus its "New program" button (problem #9), now its own bottom-nav
 * destination instead of hidden behind a 34px avatar.
 *
 * Today, Calendar and Workout history got their own bottom-nav slot; every
 * other destination from the old ten-item menu lives here, in the same
 * order the menu had them, so nothing moved twice. "New program" is here
 * too (as the design decision asks) as well as on Calendar.
 *
 * `isAdmin` is decided server-side (page.tsx calls getAdminStatus()) and
 * passed in — docs/admin-ui.md: "Add an Admin row to /more for admins only,
 * decided on the server. Hiding it is a convenience. Every admin route must
 * keep its own check" — a non-admin never sees the row, but /admin itself
 * (and every /api/admin/* route) still enforces the real gate regardless.
 */
export default function MorePageClient({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const { user } = useUser();
  const { signOut } = useClerk();
  const userEmail = user?.primaryEmailAddress?.emailAddress ?? null;

  async function handleSignOut() {
    await signOut(() => router.push("/login"));
  }

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        <div style={eyebrow}>MORE</div>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "var(--text-h1-size)",
            fontWeight: "var(--text-h1-weight)",
            lineHeight: "var(--text-h1-line)",
            color: "var(--color-text-primary)",
            marginBottom: "var(--gap-section)",
          }}
        >
          More
        </h1>

        {userEmail && (
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "var(--text-meta-size)",
              letterSpacing: "var(--text-meta-tracking)",
              color: "var(--color-text-secondary)",
              wordBreak: "break-all",
              marginBottom: "var(--space-3)",
            }}
          >
            {userEmail}
          </div>
        )}

        <div
          style={{
            background: "var(--color-bg-page)",
            border: "var(--border-hairline)",
            borderRadius: "var(--radius-md)",
            overflow: "hidden",
          }}
        >
          <MoreRow onClick={() => router.push("/generate")}>New program</MoreRow>
          <MoreRow onClick={() => router.push("/malvern-fc")}>Malvern FC</MoreRow>
          <MoreRow onClick={() => router.push("/programs/manage")}>Manage programs</MoreRow>
          <MoreRow onClick={() => router.push("/freestyle")}>Freestyle session</MoreRow>
          <MoreRow onClick={() => router.push("/timer")}>Round timer</MoreRow>
          <MoreRow onClick={() => router.push("/programming")}>Programming</MoreRow>
          <MoreRow onClick={() => router.push("/history/pbs")}>Personal bests</MoreRow>
          <MoreRow onClick={() => router.push("/settings/preferences")}>Training preferences</MoreRow>
          {isAdmin && <MoreRow onClick={() => router.push("/admin")}>Admin</MoreRow>}
          <MoreRow onClick={handleSignOut} last tone="danger">Sign out</MoreRow>
        </div>
      </div>
    </div>
  );
}

/** One full-width row per destination — the same ghost-hover recipe as the
 *  old profile menu's MenuItem, just taller: a 48px+ target instead of 11px
 *  of padding, since this is now the primary way to reach these screens
 *  rather than a quick dropdown. */
function MoreRow({
  children,
  onClick,
  last,
  tone,
}: {
  children: React.ReactNode;
  onClick: () => void;
  last?: boolean;
  tone?: "danger";
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "block",
        width: "100%",
        minHeight: "56px",
        textAlign: "left",
        background: hover ? "var(--color-wash-accent)" : "transparent",
        border: "none",
        borderBottom: last ? "none" : "var(--border-hairline)",
        padding: "16px var(--space-3)",
        fontFamily: "var(--font-body)",
        fontSize: "var(--text-body-size)",
        fontWeight: 500,
        color: tone === "danger" ? "var(--color-status-danger)" : "var(--color-text-primary)",
        cursor: "pointer",
        transition: "var(--transition-colors)",
      }}
    >
      {children}
    </button>
  );
}
