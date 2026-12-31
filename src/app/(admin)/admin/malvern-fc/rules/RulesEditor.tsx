"use client";

import { useEffect, useState } from "react";
import { Button, Input, Switch, Textarea } from "@/components/ds";
import Notice from "@/components/app/Notice";
import AdminHeader from "@/components/app/admin/AdminHeader";
import { eyebrow as meta } from "@/components/ds/text";
import type { MalvernFcEquipmentItem, MalvernFcRulesConfig } from "@/lib/malvern-fc-rules";

const EMPTY_EQUIPMENT: MalvernFcEquipmentItem = {
  id: "",
  name: "",
  quantity: 1,
  singleUser: true,
  requiresRack: false,
  requires: [],
  notes: "",
};

const EMPTY_CONFIG: MalvernFcRulesConfig = {
  session: { durationMinMinutes: 40, durationMaxMinutes: 50, athletesMin: 2, athletesMax: 4, ageRange: "" },
  equipment: [],
  athleteContext: "",
  programmingPrinciples: "",
  repeatWindowWeeks: 4,
  model: "claude-opus-5",
  maxTurns: 30,
};

type VersionSummary = { version: number; createdAt: string; createdBy: string };

/**
 * Rules editor for the Malvern FC generation workflow — equipment,
 * constraints, programming principles. Append-only: every "Publish" below
 * inserts a new version, never updates or deletes one (see
 * src/lib/malvern-fc-rules.ts and MalvernFcRule in prisma/schema.prisma).
 *
 * Fetch/save pattern mirrors ../page.tsx (the session content editor)
 * exactly — same loading/saving/error/saved states, same shape of "diff the
 * whole thing, PUT/POST it all back".
 */
export default function RulesEditor() {
  const [config, setConfig] = useState<MalvernFcRulesConfig>(EMPTY_CONFIG);
  const [currentVersion, setCurrentVersion] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [viewing, setViewing] = useState<{ version: number; config: MalvernFcRulesConfig } | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);

  async function loadCurrent() {
    const res = await fetch("/api/admin/malvern-fc/rules");
    if (res.status === 404) { setLoading(false); return; } // no rules saved yet — EMPTY_CONFIG stands
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not load rules.");
      setLoading(false);
      return;
    }
    const data = await res.json();
    setConfig(data.config);
    setCurrentVersion(data.version);
    setLoading(false);
  }

  async function loadVersions() {
    const res = await fetch("/api/admin/malvern-fc/rules/versions");
    if (res.ok) setVersions((await res.json()).versions ?? []);
    setVersionsLoading(false);
  }

  useEffect(() => {
    loadCurrent();
    loadVersions();
  }, []);

  function updateSession(patch: Partial<MalvernFcRulesConfig["session"]>) {
    setConfig((c) => ({ ...c, session: { ...c.session, ...patch } }));
  }
  function updateEquipment(i: number, patch: Partial<MalvernFcEquipmentItem>) {
    setConfig((c) => ({ ...c, equipment: c.equipment.map((e, idx) => (idx === i ? { ...e, ...patch } : e)) }));
  }
  function addEquipment() {
    setConfig((c) => ({ ...c, equipment: [...c.equipment, { ...EMPTY_EQUIPMENT }] }));
  }
  /** Blocked client-side if another row still `requires` this id — mirrors the server's own check, so a blocked delete never even reaches a failed save. */
  function removeEquipment(i: number) {
    const id = config.equipment[i]?.id;
    const dependents = config.equipment.filter((e, idx) => idx !== i && e.requires.includes(id));
    if (dependents.length > 0) {
      setError(`Can't remove "${id}" — ${dependents.map((d) => d.name || d.id).join(", ")} still requires it.`);
      return;
    }
    setError(null);
    setConfig((c) => ({ ...c, equipment: c.equipment.filter((_, idx) => idx !== i) }));
  }
  function toggleRequires(i: number, targetId: string) {
    setConfig((c) => ({
      ...c,
      equipment: c.equipment.map((e, idx) => {
        if (idx !== i) return e;
        const has = e.requires.includes(targetId);
        return { ...e, requires: has ? e.requires.filter((r) => r !== targetId) : [...e.requires, targetId] };
      }),
    }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await fetch("/api/admin/malvern-fc/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not save.");
      setSaving(false);
      return;
    }
    const data = await res.json();
    setConfig(data.config);
    setCurrentVersion(data.version);
    setSaving(false);
    setSaved(true);
    loadVersions();
  }

  async function viewVersion(version: number) {
    const res = await fetch(`/api/admin/malvern-fc/rules/versions?version=${version}`);
    if (res.ok) setViewing(await res.json());
  }

  async function restoreVersion(version: number) {
    setRestoring(version);
    setError(null);
    const res = await fetch("/api/admin/malvern-fc/rules/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not restore that version.");
      setRestoring(null);
      return;
    }
    const data = await res.json();
    setConfig(data.config);
    setCurrentVersion(data.version);
    setViewing(null);
    setRestoring(null);
    setSaved(true);
    loadVersions();
  }

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AdminHeader />
      <div style={{ maxWidth: "760px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)", marginBottom: "var(--space-1)" }}>
          Malvern FC — generation rules
        </h1>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "var(--space-4)" }}>
          Equipment, constraints and programming principles the weekly generation
          workflow reads. Publishing here never edits in place — it adds a new
          version{currentVersion !== null ? `; the live one right now is version ${currentVersion}` : ""}.
        </p>

        {error && <Notice tone="danger">{error}</Notice>}
        {saved && <Notice tone="success">Saved as a new version.</Notice>}

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading…</p>
        ) : (
          <>
            <div style={{ ...meta, marginBottom: "var(--space-2)" }}>SESSION</div>
            <div style={sectionCard}>
              <div style={gridRow}>
                <Input label="Min duration (min)" type="number" value={config.session.durationMinMinutes}
                  onChange={(e) => updateSession({ durationMinMinutes: Number(e.target.value) })} />
                <Input label="Max duration (min)" type="number" value={config.session.durationMaxMinutes}
                  onChange={(e) => updateSession({ durationMaxMinutes: Number(e.target.value) })} />
                <Input label="Min athletes" type="number" value={config.session.athletesMin}
                  onChange={(e) => updateSession({ athletesMin: Number(e.target.value) })} />
                <Input label="Max athletes" type="number" value={config.session.athletesMax}
                  onChange={(e) => updateSession({ athletesMax: Number(e.target.value) })} />
                <Input label="Age range" value={config.session.ageRange}
                  onChange={(e) => updateSession({ ageRange: e.target.value })} />
              </div>
            </div>

            <div style={{ ...meta, marginBottom: "var(--space-2)" }}>EQUIPMENT</div>
            {config.equipment.map((eq, i) => (
              <div key={i} style={sectionCard}>
                <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "flex-end", flexWrap: "wrap", marginBottom: "var(--space-2)" }}>
                  <Input label="Id (slug)" value={eq.id} onChange={(e) => updateEquipment(i, { id: e.target.value.trim() })} wrapperStyle={{ flex: "1 1 100px" }} />
                  <Input label="Name" value={eq.name} onChange={(e) => updateEquipment(i, { name: e.target.value })} wrapperStyle={{ flex: "2 1 160px" }} />
                  <Input label="Quantity" type="number" value={eq.quantity} onChange={(e) => updateEquipment(i, { quantity: Number(e.target.value) })} wrapperStyle={{ flex: "0 1 90px" }} />
                  <Button variant="ghost" size="sm" onClick={() => removeEquipment(i)} style={{ color: "var(--color-status-danger)" }}>Remove</Button>
                </div>
                <div style={{ display: "flex", gap: "var(--space-4)", marginBottom: "var(--space-2)", flexWrap: "wrap" }}>
                  {/* Switch's own `label` is an aria-label, not visible text
                      (see src/components/ds/Switch.tsx) — paired with a real
                      label here the same way log/page.tsx's travel-mode
                      toggle is, so a sighted admin can actually read it. */}
                  <label style={switchRow}>
                    <Switch checked={eq.singleUser} onChange={(v) => updateEquipment(i, { singleUser: v })} label="Single user at a time" />
                    Single user at a time
                  </label>
                  <label style={switchRow}>
                    <Switch checked={eq.requiresRack} onChange={(v) => updateEquipment(i, { requiresRack: v })} label="Occupies the rack while in use" />
                    Occupies the rack while in use
                  </label>
                </div>
                <Input label="Notes" value={eq.notes} onChange={(e) => updateEquipment(i, { notes: e.target.value })} wrapperStyle={{ marginBottom: "var(--space-2)" }} />
                <div style={{ fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-secondary)", marginBottom: "6px" }}>Requires</div>
                <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                  {config.equipment.filter((_, idx) => idx !== i).map((other) => (
                    // docs/admin-ui.md finding #18: a bare checkbox + text was
                    // well under the 48px floor. minHeight on the label (the
                    // whole clickable target), not just the checkbox itself.
                    <label key={other.id} style={requiresLabel}>
                      <input
                        type="checkbox"
                        checked={eq.requires.includes(other.id)}
                        onChange={() => toggleRequires(i, other.id)}
                        style={requiresCheckbox}
                      />
                      {other.name || other.id}
                    </label>
                  ))}
                  {config.equipment.length <= 1 && <span style={{ color: "var(--color-text-muted)", fontSize: "var(--text-label-size)" }}>No other equipment yet.</span>}
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addEquipment} style={{ marginBottom: "var(--space-4)" }}>Add equipment</Button>

            <div style={{ ...meta, marginBottom: "var(--space-2)" }}>CONTEXT &amp; PRINCIPLES</div>
            <div style={sectionCard}>
              <Textarea label="Athlete context" rows={3} value={config.athleteContext}
                onChange={(e) => setConfig((c) => ({ ...c, athleteContext: e.target.value }))}
                wrapperStyle={{ marginBottom: "var(--space-3)" }} />
              <Textarea label="Programming principles" rows={8} value={config.programmingPrinciples}
                onChange={(e) => setConfig((c) => ({ ...c, programmingPrinciples: e.target.value }))} />
            </div>

            <div style={{ ...meta, marginBottom: "var(--space-2)" }}>GENERATION</div>
            <div style={{ ...sectionCard, marginBottom: "var(--space-4)" }}>
              <div style={gridRow}>
                <Input label="Repeat window (weeks)" type="number" value={config.repeatWindowWeeks}
                  onChange={(e) => setConfig((c) => ({ ...c, repeatWindowWeeks: Number(e.target.value) }))} />
                <Input label="Model" value={config.model}
                  onChange={(e) => setConfig((c) => ({ ...c, model: e.target.value }))} />
                <Input label="Max turns" type="number" value={config.maxTurns}
                  onChange={(e) => setConfig((c) => ({ ...c, maxTurns: Number(e.target.value) }))} />
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-6)" }}>
              <Button onClick={save} disabled={saving}>{saving ? "Publishing…" : "Publish new version"}</Button>
            </div>

            <OutputContractPanel />
            <VersionHistory
              versions={versions}
              loading={versionsLoading}
              currentVersion={currentVersion}
              viewing={viewing}
              restoring={restoring}
              onView={viewVersion}
              onCloseView={() => setViewing(null)}
              onRestore={restoreVersion}
            />
          </>
        )}
      </div>
    </div>
  );
}

/** Static — these are compile-time limits in src/lib/malvern-fc.ts's malvernFcContentSchema, not fetched. */
function OutputContractPanel() {
  return (
    <>
      <div style={{ ...meta, marginBottom: "var(--space-2)" }}>OUTPUT CONTRACT (FIXED — NOT EDITABLE HERE)</div>
      <div style={{ ...sectionCard, marginBottom: "var(--space-4)" }}>
        <p style={{ ...rowText, marginBottom: "var(--space-2)" }}>
          Every generated week is validated against this before it can publish —
          see <code>malvernFcContentSchema</code> in <code>src/lib/malvern-fc.ts</code>.
        </p>
        <ul style={{ ...rowText, margin: 0, paddingLeft: "1.2em" }}>
          <li>weekLabel ≤ 80 characters, notes ≤ 2000</li>
          <li>up to 12 sections, each name ≤ 60 characters</li>
          <li>up to 20 exercises per section</li>
          <li>exercise name ≤ 100, sets ≤ 20, reps ≤ 40, notes ≤ 300 characters</li>
        </ul>
      </div>
    </>
  );
}

function VersionHistory({
  versions, loading, currentVersion, viewing, restoring, onView, onCloseView, onRestore,
}: {
  versions: VersionSummary[];
  loading: boolean;
  currentVersion: number | null;
  viewing: { version: number; config: MalvernFcRulesConfig } | null;
  restoring: number | null;
  onView: (v: number) => void;
  onCloseView: () => void;
  onRestore: (v: number) => void;
}) {
  return (
    <>
      <div style={{ ...meta, marginBottom: "var(--space-2)" }}>VERSION HISTORY</div>
      <div style={sectionCard}>
        {loading ? (
          <p style={rowText}>Loading…</p>
        ) : versions.length === 0 ? (
          <p style={rowText}>No versions saved yet.</p>
        ) : (
          versions.map((v) => (
            <div key={v.version} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-2)", padding: "8px 0", borderTop: v.version === versions[0].version ? "none" : "var(--border-hairline)" }}>
              <div>
                <span style={{ fontWeight: 600, color: "var(--color-text-primary)" }}>v{v.version}</span>
                {v.version === currentVersion && <span style={{ ...rowText, marginLeft: "8px" }}>(live)</span>}
                <div style={rowText}>{new Date(v.createdAt).toLocaleString()} · {v.createdBy}</div>
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <Button variant="ghost" size="sm" onClick={() => onView(v.version)}>View</Button>
                {v.version !== currentVersion && (
                  <Button variant="outline" size="sm" onClick={() => onRestore(v.version)} disabled={restoring === v.version}>
                    {restoring === v.version ? "Restoring…" : "Restore"}
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {viewing && (
        <div style={{ ...sectionCard, marginTop: "var(--space-3)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "var(--space-2)" }}>
            <div style={{ fontWeight: 600, color: "var(--color-text-primary)" }}>Version {viewing.version}</div>
            <Button variant="ghost" size="sm" onClick={onCloseView}>Close</Button>
          </div>
          <pre style={{ fontSize: "12px", color: "var(--color-text-secondary)", background: "var(--color-bg-surface)", padding: "var(--space-2)", borderRadius: "var(--radius-sm)", overflowX: "auto", margin: 0 }}>
            {JSON.stringify(viewing.config, null, 2)}
          </pre>
        </div>
      )}
    </>
  );
}

const sectionCard: React.CSSProperties = {
  background: "var(--color-bg-page)",
  border: "var(--border-hairline)",
  borderRadius: "var(--radius-md)",
  padding: "var(--space-3)",
  marginBottom: "var(--space-3)",
};

const gridRow: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
  gap: "var(--space-2)",
};

const rowText: React.CSSProperties = {
  fontSize: "var(--text-label-size)",
  color: "var(--color-text-muted)",
};

// minHeight, not padding — a 48px touch target regardless of font metrics.
const requiresLabel: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: "8px", minHeight: "48px",
  fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", cursor: "pointer",
};
const requiresCheckbox: React.CSSProperties = { width: "20px", height: "20px", cursor: "pointer" };

const switchRow: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: "8px", minHeight: "48px",
  fontSize: "var(--text-label-size)", color: "var(--color-text-secondary)", cursor: "pointer",
};
