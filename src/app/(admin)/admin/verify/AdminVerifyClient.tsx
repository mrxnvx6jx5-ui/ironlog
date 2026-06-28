"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Tab = "email" | "totp";

export default function AdminVerifyClient({ email }: { email: string }) {
  const router = useRouter();
  const supabase = createClient();

  const [tab, setTab] = useState<Tab>("email");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // email path
  const [emailSent, setEmailSent] = useState(false);
  const [emailCode, setEmailCode] = useState("");

  // totp path
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");

  async function elevate(body: Record<string, unknown>) {
    const res = await fetch("/api/admin/elevate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Verification failed");
    }
  }

  async function sendEmailCode() {
    setLoading(true); setError(null); setInfo(null);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    setLoading(false);
    if (error) { setError(error.message); return; }
    setEmailSent(true);
    setInfo(`We emailed a fresh 6-digit code to ${email}.`);
  }

  async function verifyEmail() {
    setLoading(true); setError(null);
    try {
      await elevate({ method: "email", token: emailCode.trim() });
      router.push("/admin");
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function startTotp() {
    setLoading(true); setError(null); setInfo(null);
    try {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const existing = factors?.totp?.[0];
      if (existing) {
        setFactorId(existing.id);
        setQrSvg(null);
        setInfo("Enter the current 6-digit code from your authenticator app.");
      } else {
        const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp" });
        if (error) throw error;
        setFactorId(data.id);
        setQrSvg(data.totp.qr_code);
        setInfo("Scan this QR code with your authenticator app, then enter the 6-digit code.");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function verifyTotp() {
    if (!factorId) return;
    setLoading(true); setError(null);
    try {
      await elevate({ method: "totp", factorId, code: totpCode.trim() });
      router.push("/admin");
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: "420px", padding: "0 24px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 600, color: "#111827", marginBottom: "4px" }}>Admin verification</h1>
        <p style={{ color: "#6b7280", fontSize: "14px", marginBottom: "24px" }}>
          Confirm a one-time code to unlock the admin console for this session.
        </p>

        <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
          <button onClick={() => setTab("email")} style={tabStyle(tab === "email")}>Email code</button>
          <button onClick={() => setTab("totp")} style={tabStyle(tab === "totp")}>Authenticator / QR</button>
        </div>

        {error && <div style={box("#dc2626")}>{error}</div>}
        {info && <div style={box("#2563eb")}>{info}</div>}

        <div style={card}>
          {tab === "email" ? (
            <>
              {!emailSent ? (
                <button onClick={sendEmailCode} disabled={loading} style={primary(loading)}>
                  {loading ? "Sending…" : "Email me a code"}
                </button>
              ) : (
                <>
                  <input value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric" placeholder="123456" style={codeInput} />
                  <button onClick={verifyEmail} disabled={loading || emailCode.length < 6} style={primary(loading || emailCode.length < 6)}>
                    {loading ? "Verifying…" : "Verify"}
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              {!factorId ? (
                <button onClick={startTotp} disabled={loading} style={primary(loading)}>
                  {loading ? "Preparing…" : "Set up / use authenticator"}
                </button>
              ) : (
                <>
                  {qrSvg && (
                    <div style={{ display: "flex", justifyContent: "center", marginBottom: "16px" }}
                      dangerouslySetInnerHTML={{ __html: qrSvg }} />
                  )}
                  <input value={totpCode} onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric" placeholder="123456" style={codeInput} />
                  <button onClick={verifyTotp} disabled={loading || totpCode.length < 6} style={primary(loading || totpCode.length < 6)}>
                    {loading ? "Verifying…" : "Verify"}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "24px" };

function box(color: string): React.CSSProperties {
  return {
    background: color === "#dc2626" ? "rgba(220,38,38,0.08)" : "rgba(37,99,235,0.08)",
    border: `1px solid ${color}40`,
    borderRadius: "6px",
    padding: "12px 14px",
    color,
    fontSize: "13px",
    marginBottom: "16px",
  };
}

function tabStyle(active: boolean): React.CSSProperties {
  return {
    flex: 1,
    padding: "10px",
    borderRadius: "8px",
    border: `1px solid ${active ? "#F28500" : "#d1d5db"}`,
    background: active ? "#F28500" : "#fff",
    color: active ? "#fff" : "#374151",
    fontSize: "13px",
    fontWeight: 600,
    cursor: "pointer",
  };
}

const codeInput: React.CSSProperties = {
  width: "100%",
  padding: "14px",
  border: "1px solid #d1d5db",
  borderRadius: "8px",
  fontSize: "20px",
  letterSpacing: "0.3em",
  textAlign: "center",
  marginBottom: "12px",
  boxSizing: "border-box",
};

function primary(disabled: boolean): React.CSSProperties {
  return {
    width: "100%",
    padding: "14px",
    background: "#F28500",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    fontSize: "14px",
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
  };
}
