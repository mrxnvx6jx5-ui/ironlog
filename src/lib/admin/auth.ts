import crypto from "crypto";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export const ELEVATION_COOKIE = "admin_elevated";
export const ELEVATION_TTL_MS = 30 * 60 * 1000; // 30 minutes

// ---------------------------------------------------------------------------
// Pure helpers (no env / IO) — unit tested.
// ---------------------------------------------------------------------------

export function parseAdminEmails(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(
  email: string | null | undefined,
  raw: string | undefined | null = process.env.ADMIN_EMAILS,
): boolean {
  if (!email) return false;
  return parseAdminEmails(raw).includes(email.trim().toLowerCase());
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Sign a short-lived elevation token binding the admin session to a uid. */
export function signElevation(
  uid: string,
  secret: string,
  ttlMs: number = ELEVATION_TTL_MS,
  now: number = Date.now(),
): string {
  const payload = b64url(Buffer.from(JSON.stringify({ uid, exp: now + ttlMs })));
  const sig = b64url(crypto.createHmac("sha256", secret).update(payload).digest());
  return `${payload}.${sig}`;
}

/** Verify an elevation token; returns the uid if valid & unexpired, else null. */
export function verifyElevation(
  token: string | undefined | null,
  secret: string,
  now: number = Date.now(),
): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;

  const expected = b64url(crypto.createHmac("sha256", secret).update(payload).digest());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
    if (typeof decoded.uid !== "string" || typeof decoded.exp !== "number") return null;
    if (decoded.exp <= now) return null;
    return decoded.uid;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Server-side context helpers.
// ---------------------------------------------------------------------------

function getSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is not configured");
  return secret;
}

export type AdminStatus = {
  user: { id: string; email: string | null } | null;
  isAllowlisted: boolean;
  isElevated: boolean;
};

export async function getAdminStatus(): Promise<AdminStatus> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { user: null, isAllowlisted: false, isElevated: false };

  const isAllowlisted = isAdminEmail(user.email);
  let isElevated = false;
  if (isAllowlisted) {
    const cookieStore = await cookies();
    const token = cookieStore.get(ELEVATION_COOKIE)?.value;
    isElevated = verifyElevation(token, getSecret()) === user.id;
  }

  return { user: { id: user.id, email: user.email ?? null }, isAllowlisted, isElevated };
}

/** Issue the elevation cookie for the current admin session. */
export async function setElevationCookie(uid: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ELEVATION_COOKIE, signElevation(uid, getSecret()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(ELEVATION_TTL_MS / 1000),
  });
}
