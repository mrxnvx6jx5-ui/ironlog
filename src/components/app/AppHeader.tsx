"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useUser, useClerk } from "@clerk/nextjs";
import { Button } from "@/components/ds";

/** App bar with the IronLog wordmark, AI Coach link, and the profile menu. */
export default function AppHeader() {
  const router = useRouter();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [menuOpen, setMenuOpen] = useState(false);
  const userEmail = user?.primaryEmailAddress?.emailAddress ?? null;

  async function handleSignOut() {
    await signOut(() => router.push("/login"));
  }

  function go(path: string) {
    setMenuOpen(false);
    router.push(path);
  }

  return (
    <div
      style={{
        background: "var(--color-bg-page)",
        borderBottom: "var(--border-hairline)",
        padding: "var(--space-3) var(--space-4)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <h1
        style={{
          fontFamily: "var(--font-display)",
          color: "var(--color-brand-primary)",
          fontSize: "22px",
          fontWeight: 700,
          letterSpacing: "-0.01em",
          cursor: "pointer",
          margin: 0,
        }}
        onClick={() => router.push("/today")}
      >
        GymClub.app
      </h1>
      <div
        style={{
          display: "flex",
          gap: "var(--gap-inline)",
          alignItems: "center",
        }}
      >
        <Button
          variant="secondary"
          size="sm"
          onClick={() => router.push("/generate")}
        >
          New program
        </Button>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Profile menu"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            style={{
              width: "34px",
              height: "34px",
              borderRadius: "var(--radius-full)",
              background: "var(--color-brand-primary)",
              color: "var(--color-text-on-primary)",
              border: "none",
              boxShadow: "var(--shadow-press)",
              fontFamily: "var(--font-body)",
              fontSize: "14px",
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "var(--transition-colors)",
            }}
          >
            {(userEmail?.[0] ?? "U").toUpperCase()}
          </button>
          {menuOpen && (
            <>
              <div
                onClick={() => setMenuOpen(false)}
                style={{ position: "fixed", inset: 0, zIndex: 10 }}
              />
              <div
                role="menu"
                style={{
                  position: "absolute",
                  right: 0,
                  top: "42px",
                  zIndex: 11,
                  background: "var(--color-bg-page)",
                  border: "var(--border-hairline)",
                  borderRadius: "var(--radius-md)",
                  boxShadow: "var(--shadow-md)",
                  minWidth: "210px",
                  overflow: "hidden",
                }}
              >
                {userEmail && (
                  <div
                    style={{
                      padding: "var(--gap-inline) var(--space-3)",
                      borderBottom: "var(--border-hairline)",
                      fontFamily: "var(--font-mono)",
                      fontSize: "var(--text-meta-size)",
                      letterSpacing: "var(--text-meta-tracking)",
                      color: "var(--color-text-muted)",
                      wordBreak: "break-all",
                    }}
                  >
                    {userEmail}
                  </div>
                )}
                <MenuItem onClick={() => go("/today")}>Today</MenuItem>
                <MenuItem onClick={() => go("/programs")}>Calendar</MenuItem>
                <MenuItem onClick={() => go("/malvern-fc")}>Malvern FC</MenuItem>
                <MenuItem onClick={() => go("/programs/manage")}>
                  Manage programs
                </MenuItem>
                <MenuItem onClick={() => go("/freestyle")}>
                  Freestyle session
                </MenuItem>
                <MenuItem onClick={() => go("/timer")}>Round timer</MenuItem>
                <MenuItem onClick={() => go("/programming")}>
                  Programming
                </MenuItem>
                <MenuItem onClick={() => go("/history")}>
                  Workout history
                </MenuItem>
                <MenuItem onClick={() => go("/history/pbs")}>
                  Personal bests
                </MenuItem>
                <MenuItem onClick={() => go("/settings/preferences")}>
                  Training preferences
                </MenuItem>
                <MenuItem
                  onClick={handleSignOut}
                  style={{
                    color: "var(--color-status-danger)",
                    borderTop: "var(--border-hairline)",
                  }}
                >
                  Sign out
                </MenuItem>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Menu rows share the ghost-button hover recipe: a 10% Sunburn wash, no opacity shift. */
function MenuItem({
  children,
  style,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      role="menuitem"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "block",
        width: "100%",
        textAlign: "left",
        background: hover ? "var(--color-wash-accent)" : "transparent",
        border: "none",
        padding: "11px var(--space-3)",
        fontFamily: "var(--font-body)",
        fontSize: "var(--text-label-size)",
        fontWeight: 500,
        color: "var(--color-text-secondary)",
        cursor: "pointer",
        transition: "var(--transition-colors)",
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
