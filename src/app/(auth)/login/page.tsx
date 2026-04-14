"use client";

import { createClient } from "@/lib/supabase/client";
import { useState } from "react";

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClient();

  async function handleApple() {
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "apple",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
  }

  return (
    <div style={{
      minHeight: "100vh",
      background: "#0f0f0f",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "system-ui, sans-serif",
    }}>
      <div style={{ width: "100%", maxWidth: "360px", padding: "0 24px" }}>

        <div style={{ textAlign: "center", marginBottom: "48px" }}>
          <h1 style={{
            fontSize: "28px",
            fontWeight: "600",
            color: "#e8ff47",
            letterSpacing: "-0.03em",
            marginBottom: "8px",
          }}>IronLog</h1>
          <p style={{ color: "#666", fontSize: "14px" }}>Sign in to continue</p>
        </div>

        {error && (
          <div style={{
            background: "rgba(255,85,85,0.1)",
            border: "1px solid rgba(255,85,85,0.3)",
            borderRadius: "6px",
            padding: "12px 14px",
            color: "#ff8080",
            fontSize: "13px",
            marginBottom: "16px",
          }}>
            {error}
          </div>
        )}

        <button
          onClick={handleApple}
          disabled={loading}
          style={{
            width: "100%",
            padding: "16px",
            background: "#fff",
            color: "#000",
            border: "none",
            borderRadius: "8px",
            fontSize: "15px",
            fontWeight: "600",
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.7 : 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
          }}
        >
           {loading ? "Signing in..." : "Sign in with Apple"}
        </button>

        <p style={{
          textAlign: "center",
          color: "#444",
          fontSize: "12px",
          marginTop: "32px",
          lineHeight: "1.6",
        }}>
          Uses Face ID on iPhone.<br />
          Your data is private and stored securely.
        </p>

      </div>
    </div>
  );
}
