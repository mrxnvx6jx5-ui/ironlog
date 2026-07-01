"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Step = "email" | "code";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<string | null>(null);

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

  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true },
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setStep("code");
    setInfo(`We sent a 6-digit code to ${email.trim()}`);
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }
    // Onboarding gate (dashboard layout) sends new users to /onboarding.
    router.push("/programs");
  }

  function resetToEmail() {
    setStep("email");
    setCode("");
    setError(null);
    setInfo(null);
  }

  return (
    <div style={{
      minHeight: "100vh",
      background: "#ffffff",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "system-ui, sans-serif",
    }}>
      <div style={{ width: "100%", maxWidth: "360px", padding: "0 24px" }}>

        <div style={{ textAlign: "center", marginBottom: "40px" }}>
          <h1 style={{
            fontSize: "28px",
            fontWeight: "600",
            color: "#F28500",
            letterSpacing: "-0.03em",
            marginBottom: "8px",
          }}>IronLog</h1>
          <p style={{ color: "#6b7280", fontSize: "14px" }}>
            {step === "email"
              ? "Sign in with your email — no password needed"
              : "Check your email for a 6-digit code"}
          </p>
        </div>

        {error && (
          <div style={{
            background: "rgba(220,38,38,0.08)",
            border: "1px solid rgba(220,38,38,0.25)",
            borderRadius: "6px",
            padding: "12px 14px",
            color: "#dc2626",
            fontSize: "13px",
            marginBottom: "16px",
          }}>
            {error}
          </div>
        )}

        {info && (
          <div style={{
            background: "rgba(37,99,235,0.08)",
            border: "1px solid rgba(37,99,235,0.25)",
            borderRadius: "6px",
            padding: "12px 14px",
            color: "#2563eb",
            fontSize: "13px",
            marginBottom: "16px",
          }}>
            {info}
          </div>
        )}

        {step === "email" ? (
          <form onSubmit={handleSendCode}>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
            />
            <button type="submit" disabled={loading || !email.trim()} style={primaryButtonStyle(loading || !email.trim())}>
              {loading ? "Sending code…" : "Email me a 6-digit code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyCode}>
            <p style={{ color: "#6b7280", fontSize: "13px", textAlign: "center", marginBottom: "12px", lineHeight: "1.5" }}>
              Enter the 6-digit code we emailed you. It expires in an hour.
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              style={{ ...inputStyle, letterSpacing: "0.3em", textAlign: "center", fontSize: "20px" }}
            />
            <button type="submit" disabled={loading || code.length < 6} style={primaryButtonStyle(loading || code.length < 6)}>
              {loading ? "Verifying…" : "Verify & sign in"}
            </button>
            <button type="button" onClick={resetToEmail} style={linkButtonStyle}>
              Use a different email
            </button>
          </form>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "24px 0" }}>
          <div style={{ flex: 1, height: "1px", background: "#e5e7eb" }} />
          <span style={{ color: "#9ca3af", fontSize: "12px" }}>or</span>
          <div style={{ flex: 1, height: "1px", background: "#e5e7eb" }} />
        </div>

        <button
          onClick={handleApple}
          disabled={loading}
          style={{
            width: "100%",
            padding: "16px",
            background: "#1c1c1e",
            color: "#fff",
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
          {loading ? "Please wait…" : "Sign in with Apple"}
        </button>

        <p style={{
          textAlign: "center",
          color: "#9ca3af",
          fontSize: "12px",
          marginTop: "32px",
          lineHeight: "1.6",
        }}>
          Passwordless — we email you a one-time code.<br />
          Your data is private and stored securely.
        </p>

      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "14px 16px",
  background: "#fff",
  border: "1px solid #d1d5db",
  borderRadius: "8px",
  fontSize: "15px",
  marginBottom: "12px",
  boxSizing: "border-box",
  fontFamily: "inherit",
};

function primaryButtonStyle(disabled: boolean): React.CSSProperties {
  return {
    width: "100%",
    padding: "16px",
    background: "#F28500",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    fontSize: "15px",
    fontWeight: "600",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.7 : 1,
  };
}

const linkButtonStyle: React.CSSProperties = {
  width: "100%",
  padding: "12px",
  marginTop: "8px",
  background: "transparent",
  color: "#6b7280",
  border: "none",
  fontSize: "13px",
  cursor: "pointer",
};
