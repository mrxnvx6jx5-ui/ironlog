"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { chip, FIELD_GROUPS } from "@/components/app/PreferenceFields";
import {
  EMPTY_FORM,
  fromStored,
  hasRequired,
  toPayload,
  type PreferencesForm,
} from "@/lib/onboarding/form";

/**
 * Edit stored training preferences. Same fields as onboarding — they live in
 * PreferenceFields — presented as tabs rather than a wizard, because this is
 * for changing one thing, not walking the whole set.
 */
export default function PreferencesPage() {
  const router = useRouter();
  const [form, setForm] = useState<PreferencesForm>(EMPTY_FORM);
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/onboarding")
      .then((res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        return res.json();
      })
      .then((data) => {
        if (data?.preferences) setForm(fromStored(data.preferences));
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [router]);

  function set<K extends keyof PreferencesForm>(key: K, value: PreferencesForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    // Any edit invalidates the "saved" confirmation.
    setSaved(false);
  }

  const canSave = hasRequired(form);

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSaved(false);

    const res = await fetch("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toPayload(form)),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not save your preferences. Please try again.");
      setSaving(false);
      return;
    }
    setSaving(false);
    setSaved(true);
  }

  const ActiveGroup = FIELD_GROUPS[tab].Component;

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        {/* Only reachable via the profile menu, from any screen — router.back()
            returns to whichever one that was. */}
        <Button variant="outline" size="sm" onClick={() => router.back()}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>Training preferences</h1>
      </div>

      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-12)" }}>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)" }}>
          The AI coach uses these to generate your programs. Update them any time.
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "var(--gap-section)" }}>
          {FIELD_GROUPS.map((g, i) => (
            <button key={g.title} type="button" onClick={() => setTab(i)} aria-pressed={i === tab} style={chip(i === tab)}>
              {g.title}
            </button>
          ))}
        </div>

        {error && <Notice tone="danger">{error}</Notice>}
        {saved && <Notice tone="success">Preferences saved.</Notice>}

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading…</p>
        ) : (
          <Card padding="var(--space-4)">
            <ActiveGroup form={form} set={set} />
          </Card>
        )}

        {/* Exercise overhaul Step 3 Part B item 6 (docs/exercise-overhaul.md):
            CC BY-SA 4.0 requires crediting both art sources wherever the app
            is shared, not just in public/exercise-art/ATTRIBUTION.md — this
            is the only settings/about screen this app has. */}
        {!loading && (
          <div style={{ marginTop: "var(--gap-section)" }}>
            <h2 style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)", textTransform: "uppercase", marginBottom: "var(--gap-inline)" }}>
              Credits
            </h2>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", lineHeight: 1.6 }}>
              Exercise animations use art from{" "}
              <a href="https://github.com/bryllim/workout-guide" target="_blank" rel="noreferrer" style={{ color: "var(--color-text-link)" }}>
                Workout Guide
              </a>{" "}
              by Bryl Lim and{" "}
              <a href="https://github.com/everkinetic/data" target="_blank" rel="noreferrer" style={{ color: "var(--color-text-link)" }}>
                Everkinetic
              </a>{" "}
              by Greg Priday, both licensed under{" "}
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" style={{ color: "var(--color-text-link)" }}>
                CC BY-SA 4.0
              </a>
              .
            </p>
          </div>
        )}
      </div>

      {!loading && (
        // bottom: var(--bottom-nav-height) — not 0 — so this doesn't sit
        // under AppHeader's bottom nav; see BottomNav's own comment.
        <div style={{ position: "fixed", bottom: "var(--bottom-nav-height, 0px)", left: 0, right: 0, background: "var(--color-bg-page)", borderTop: "var(--border-hairline)", padding: "12px var(--space-4)" }}>
          <div style={{ maxWidth: "620px", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <span style={{ fontFamily: "var(--font-mono)", color: "var(--color-text-muted)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)" }}>
              {canSave ? "" : "GOAL, EXPERIENCE AND EQUIPMENT ARE REQUIRED."}
            </span>
            <Button variant="primary" onClick={handleSave} disabled={saving || !canSave}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
