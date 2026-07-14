"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useUser, useClerk } from "@clerk/nextjs";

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
    <div style={{ background: "#ffffff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <h1
        style={{ color: "#F28500", fontSize: "18px", fontWeight: 600, letterSpacing: "-0.02em", cursor: "pointer", margin: 0 }}
        onClick={() => router.push("/today")}
      >
        GymClub.app
      </h1>
      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <button onClick={() => router.push("/generate")} style={secondary}>New Program</button>
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Profile menu"
            style={{
              width: "34px", height: "34px", borderRadius: "50%", background: "#F28500", color: "#fff",
              border: "none", fontSize: "14px", fontWeight: 600, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            {(userEmail?.[0] ?? "U").toUpperCase()}
          </button>
          {menuOpen && (
            <>
              <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 10 }} />
              <div style={{
                position: "absolute", right: 0, top: "42px", zIndex: 11, background: "#fff",
                border: "1px solid #e5e7eb", borderRadius: "10px", boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
                minWidth: "210px", overflow: "hidden",
              }}>
                {userEmail && (
                  <div style={{ padding: "10px 14px", borderBottom: "1px solid #f3f4f6", fontSize: "12px", color: "#6b7280", wordBreak: "break-all" }}>
                    {userEmail}
                  </div>
                )}
                <button onClick={() => go("/today")} style={menuItem}>Today</button>
                <button onClick={() => go("/programs")} style={menuItem}>Calendar</button>
                <button onClick={() => go("/programs/manage")} style={menuItem}>Manage programs</button>
                <button onClick={() => go("/freestyle")} style={menuItem}>Freestyle session</button>
                <button onClick={() => go("/timer")} style={menuItem}>Round timer</button>
                <button onClick={() => go("/history")} style={menuItem}>Workout history</button>
                <button onClick={() => go("/history/pbs")} style={menuItem}>Personal bests</button>
                <button onClick={() => go("/settings/preferences")} style={menuItem}>Training preferences</button>
                <button onClick={handleSignOut} style={{ ...menuItem, color: "#dc2626", borderTop: "1px solid #f3f4f6" }}>Sign out</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const secondary: React.CSSProperties = { background: "#4169E1", color: "#fff", border: "none", borderRadius: "6px", fontSize: "12px", fontWeight: 600, padding: "6px 12px", cursor: "pointer" };
const menuItem: React.CSSProperties = { display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", padding: "11px 14px", fontSize: "13px", color: "#374151", cursor: "pointer" };
