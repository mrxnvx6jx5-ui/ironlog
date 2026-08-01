"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Select, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { parseWorkoutSheet } from "@/lib/history/import/parse";
import { ImportFormatError, type DateOrder, type ParseResult, type Unit } from "@/lib/history/import/types";
import {
  CONFIDENT_SCORE,
  matchAllNames,
  type LibraryEntry,
  type NameMatch,
} from "@/lib/history/import/match";
import {
  groupIntoWorkouts,
  mappingKey,
  summarise,
  type NameMapping,
} from "@/lib/history/import/group";

type ImportResult = {
  importedWorkouts: number;
  importedSets: number;
  skippedDates: string[];
  failedDates: string[];
};

/** Sentinel for "don't import this exercise" in the mapping <select>. */
const SKIP = "__skip__";

export default function ImportHistoryPage() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [rawText, setRawText] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryEntry[] | null>(null);
  const [matches, setMatches] = useState<NameMatch[]>([]);
  const [mapping, setMapping] = useState<NameMapping>({});
  const [unit, setUnit] = useState<Unit>("kg");
  const [dateOrder, setDateOrder] = useState<Exclude<DateOrder, "iso">>("dmy");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  // Re-parsed whenever the date-order toggle changes, so the preview reflects it.
  const parsed: ParseResult | null = useMemo(() => {
    if (!rawText) return null;
    try {
      return parseWorkoutSheet(rawText, { dateOrder });
    } catch {
      return null;
    }
  }, [rawText, dateOrder]);

  const grouped = useMemo(() => {
    if (!parsed) return null;
    return groupIntoWorkouts(parsed.sets, mapping, unit);
  }, [parsed, mapping, unit]);

  const summary = useMemo(
    () => (grouped ? summarise(grouped.workouts) : null),
    [grouped],
  );

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setResult(null);

    if (!/\.(csv|tsv|txt)$/i.test(file.name)) {
      setError(
        `"${file.name}" isn't a CSV. In Google Sheets choose File → Download → Comma-separated values, then upload that file.`,
      );
      return;
    }

    const text = await file.text();
    let parsedSheet: ParseResult;
    try {
      parsedSheet = parseWorkoutSheet(text, { dateOrder: "dmy" });
    } catch (e) {
      setError(e instanceof ImportFormatError ? e.message : "Could not read that file.");
      return;
    }

    // Fetch the library once, then match every distinct name against it.
    let entries = library;
    if (!entries) {
      const res = await fetch("/api/library");
      if (!res.ok) {
        setError("Could not load the exercise library. Try again in a moment.");
        return;
      }
      entries = ((await res.json()).exercises ?? []) as LibraryEntry[];
      setLibrary(entries);
    }

    const nameMatches = matchAllNames(
      parsedSheet.sets.map((s) => s.exerciseName),
      entries,
    );

    // Pre-select confident matches; leave the rest for the athlete to resolve.
    const initial: NameMapping = {};
    for (const m of nameMatches) {
      const best = m.candidates[0];
      initial[mappingKey(m.sourceName)] =
        best && best.score >= CONFIDENT_SCORE ? best.id : null;
    }

    setFileName(file.name);
    setRawText(text);
    setDateOrder(parsedSheet.dateOrder === "mdy" ? "mdy" : "dmy");
    setMatches(nameMatches);
    setMapping(initial);
  }, [library]);

  function reset() {
    setFileName(null);
    setRawText(null);
    setMatches([]);
    setMapping({});
    setError(null);
    setResult(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function commit() {
    if (!grouped || grouped.workouts.length === 0) return;
    setImporting(true);
    setError(null);

    const res = await fetch("/api/history/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workouts: grouped.workouts.map((w) => ({
          date: w.date,
          exercises: w.exercises.map((e) => ({
            libraryExerciseId: e.libraryExerciseId,
            sets: e.sets,
          })),
        })),
      }),
    });
    setImporting(false);

    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Import failed.");
      return;
    }
    setResult(await res.json());
  }

  /** Per-source-name set counts, for the mapping table. */
  const setCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of parsed?.sets ?? []) {
      const k = mappingKey(s.exerciseName);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [parsed]);

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        <Button variant="outline" size="sm" onClick={() => router.push("/history")}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>
          Import history
        </h1>
      </div>

      <div style={{ maxWidth: "760px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        {error && <Notice tone="danger">{error}</Notice>}

        {result ? (
          <ImportDone result={result} onAgain={reset} onDone={() => router.push("/history")} />
        ) : !parsed ? (
          <DropZone
            dragging={dragging}
            setDragging={setDragging}
            fileInput={fileInput}
            onFile={handleFile}
          />
        ) : (
          <>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-3)" }}>
              Read <strong>{fileName}</strong> — {parsed.sets.length} set{parsed.sets.length === 1 ? "" : "s"} across{" "}
              {summary?.workouts ?? 0} workout{summary?.workouts === 1 ? "" : "s"}. Nothing is saved until you import.
            </p>

            <Card tone="surface" padding="var(--space-3)" style={{ marginBottom: "var(--gap-inline)" }}>
              <div style={{ ...eyebrow, marginBottom: "var(--space-2)" }}>HOW THE SHEET WAS READ</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "var(--space-3)" }}>
                <Detail label="Exercise" value={parsed.columns.exercise} />
                <Detail label="Date" value={parsed.columns.date} />
                <Detail label="Reps" value={parsed.columns.reps} />
                <Detail label="Weight" value={parsed.columns.weight} />
              </div>

              <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", marginTop: "var(--space-3)" }}>
                <Select
                  label="Weight unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as Unit)}
                  wrapperStyle={{ flex: "1 1 160px" }}
                >
                  <option value="kg">Kilograms (kg)</option>
                  <option value="lb">Pounds (lb) — converted to kg</option>
                </Select>

                {parsed.dateOrder !== "iso" && (
                  <Select
                    label="Date format"
                    value={dateOrder}
                    onChange={(e) => setDateOrder(e.target.value as "dmy" | "mdy")}
                    wrapperStyle={{ flex: "1 1 160px" }}
                  >
                    <option value="dmy">Day first (31/12/2026)</option>
                    <option value="mdy">Month first (12/31/2026)</option>
                  </Select>
                )}
              </div>

              {parsed.dateOrderAmbiguous && (
                <Notice tone="info" label="CHECK THIS" style={{ marginTop: "var(--space-3)", marginBottom: 0 }}>
                  Your dates could be read either way round. Reading them as{" "}
                  <strong>{dateOrder === "dmy" ? "day first" : "month first"}</strong> puts the
                  first workout on{" "}
                  <strong>{summary?.firstDate ? formatDay(summary.firstDate) : "—"}</strong>. Switch
                  the format above if that&apos;s wrong.
                </Notice>
              )}
            </Card>

            <h2 style={{ ...eyebrow, margin: "var(--space-4) 0 var(--space-2)" }}>
              MATCH EXERCISES TO YOUR LIBRARY
            </h2>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-3)" }}>
              Every logged set has to point at a library exercise, so history and personal bests
              line up with the rest of your training. Confident matches are already selected.
            </p>

            <Card padding="0" style={{ overflow: "hidden", marginBottom: "var(--space-4)" }}>
              {matches.map((m, i) => {
                const key = mappingKey(m.sourceName);
                const selected = mapping[key] ?? null;
                const best = m.candidates[0];
                const confident = !!best && best.score >= CONFIDENT_SCORE && selected === best.id;
                return (
                  <div
                    key={key}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr) auto",
                      gap: "var(--space-3)",
                      alignItems: "center",
                      padding: "12px var(--space-3)",
                      borderBottom: i === matches.length - 1 ? "none" : "var(--border-hairline)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-primary)", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {m.sourceName}
                      </div>
                      <div style={eyebrow}>{setCounts.get(key) ?? 0} SETS</div>
                    </div>

                    <select
                      value={selected ?? SKIP}
                      aria-label={`Library exercise for ${m.sourceName}`}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [key]: e.target.value === SKIP ? null : e.target.value,
                        }))
                      }
                      style={selectStyle}
                    >
                      <option value={SKIP}>Skip this exercise</option>
                      {/* Suggestions first, then the full library as a fallback. */}
                      {m.candidates.length > 0 && (
                        <optgroup label="Suggested">
                          {m.candidates.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({Math.round(c.score * 100)}%)
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="All exercises">
                        {(library ?? [])
                          .slice()
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map((l) => (
                            <option key={l.id} value={l.id}>{l.name}</option>
                          ))}
                      </optgroup>
                    </select>

                    <div style={{ justifySelf: "end" }}>
                      {selected == null ? (
                        <Tag tone="neutral" size="sm">Skipped</Tag>
                      ) : confident ? (
                        <Tag tone="success" size="sm">Matched</Tag>
                      ) : (
                        <Tag tone="ochre" size="sm">Check</Tag>
                      )}
                    </div>
                  </div>
                );
              })}
            </Card>

            {parsed.issues.length > 0 && (
              <Notice tone="info" label="ROWS SKIPPED">
                {parsed.issues.length} row{parsed.issues.length === 1 ? "" : "s"} couldn&apos;t be
                read and won&apos;t be imported:
                <ul style={{ margin: "var(--space-2) 0 0", paddingLeft: "18px" }}>
                  {parsed.issues.slice(0, 5).map((issue) => (
                    <li key={issue.rowNumber}>Row {issue.rowNumber}: {issue.reason}</li>
                  ))}
                </ul>
                {parsed.issues.length > 5 && (
                  <div style={{ marginTop: "var(--space-1)" }}>…and {parsed.issues.length - 5} more.</div>
                )}
              </Notice>
            )}

            <Card tone="surface" padding="var(--space-3)" style={{ marginBottom: "var(--space-4)" }}>
              <div style={{ ...eyebrow, marginBottom: "var(--space-2)" }}>READY TO IMPORT</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--gap-section)" }}>
                <Stat value={String(summary?.workouts ?? 0)} label="WORKOUTS" />
                <Stat value={String(summary?.sets ?? 0)} label="SETS" />
                <Stat
                  value={
                    summary?.firstDate
                      ? `${formatDay(summary.firstDate)} – ${formatDay(summary.lastDate!)}`
                      : "—"
                  }
                  label="DATE RANGE"
                />
              </div>
              {grouped && grouped.skippedSets > 0 && (
                <p style={{ ...eyebrow, marginTop: "var(--space-3)", textTransform: "none" }}>
                  {grouped.skippedSets} set{grouped.skippedSets === 1 ? "" : "s"} will be left out
                  ({grouped.skippedNames.join(", ")}).
                </p>
              )}
            </Card>

            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
              <Button
                variant="primary"
                onClick={commit}
                disabled={importing || !summary || summary.sets === 0}
              >
                {importing
                  ? "Importing…"
                  : `Import ${summary?.sets ?? 0} set${summary?.sets === 1 ? "" : "s"}`}
              </Button>
              <Button variant="outline" onClick={reset} disabled={importing}>Choose a different file</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function DropZone({
  dragging,
  setDragging,
  fileInput,
  onFile,
}: {
  dragging: boolean;
  setDragging: (v: boolean) => void;
  fileInput: React.RefObject<HTMLInputElement | null>;
  onFile: (file: File) => void;
}) {
  return (
    <>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) onFile(file);
        }}
        onClick={() => fileInput.current?.click()}
        style={{
          border: dragging ? "1.5px solid var(--color-brand-primary)" : "1.5px dashed var(--color-border-strong)",
          background: dragging ? "var(--color-bg-surface)" : "var(--color-bg-page)",
          borderRadius: "var(--radius-lg)",
          padding: "var(--space-8) var(--space-4)",
          textAlign: "center",
          cursor: "pointer",
          transition: "var(--transition-colors)",
          marginBottom: "var(--space-4)",
        }}
      >
        <div style={{ ...eyebrow, color: "var(--color-brand-accent)" }}>CSV FILE</div>
        <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", color: "var(--color-text-primary)", margin: "var(--space-2) 0" }}>
          Drop your sheet here
        </div>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", margin: 0 }}>
          or click to choose a file
        </p>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
          }}
          style={{ display: "none" }}
        />
      </div>

      <Card tone="surface" padding="var(--space-3)">
        <div style={{ ...eyebrow, marginBottom: "var(--space-2)" }}>EXPORTING FROM GOOGLE SHEETS</div>
        <ol style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", lineHeight: 1.8, margin: 0, paddingLeft: "18px" }}>
          <li>Open your sheet and choose <strong>File → Download → Comma-separated values (.csv)</strong>.</li>
          <li>Upload the downloaded file here.</li>
        </ol>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginTop: "var(--space-3)", marginBottom: 0 }}>
          The sheet needs a header row with a column for the exercise, the date, the reps, and the
          weight. Names like <em>Movement</em>, <em>Load</em> or <em>Weight (kg)</em> are recognised
          too, and any extra columns are ignored.
        </p>
      </Card>
    </>
  );
}

function ImportDone({
  result,
  onAgain,
  onDone,
}: {
  result: ImportResult;
  onAgain: () => void;
  onDone: () => void;
}) {
  const nothing = result.importedWorkouts === 0;
  return (
    <>
      <Card tone="surface" padding="var(--pad-tile)" style={{ textAlign: "center", marginBottom: "var(--space-4)" }}>
        <div style={{ ...eyebrow, color: "var(--color-brand-accent)" }}>
          {nothing ? "NOTHING IMPORTED" : "IMPORT COMPLETE"}
        </div>
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", color: "var(--color-text-primary)", margin: "var(--space-2) 0" }}>
          {nothing
            ? "No new workouts were added"
            : `${result.importedWorkouts} workout${result.importedWorkouts === 1 ? "" : "s"} added`}
        </h2>
        {!nothing && (
          <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", margin: 0 }}>
            {result.importedSets} set{result.importedSets === 1 ? "" : "s"} are now in your history
            and counted towards your personal bests.
          </p>
        )}
      </Card>

      {result.skippedDates.length > 0 && (
        <Notice tone="info" label="ALREADY LOGGED">
          {result.skippedDates.length} date{result.skippedDates.length === 1 ? "" : "s"} already had
          workouts recorded, so {result.skippedDates.length === 1 ? "it was" : "they were"} left
          alone rather than duplicated: {result.skippedDates.map(formatDay).join(", ")}.
        </Notice>
      )}

      {result.failedDates.length > 0 && (
        <Notice tone="danger">
          {result.failedDates.length} workout{result.failedDates.length === 1 ? "" : "s"} could not
          be saved and {result.failedDates.length === 1 ? "was" : "were"} rolled back:{" "}
          {result.failedDates.map(formatDay).join(", ")}. Nothing partial was left behind — try
          importing those dates again.
        </Notice>
      )}

      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
        <Button variant="primary" onClick={onDone}>View history</Button>
        <Button variant="outline" onClick={onAgain}>Import another sheet</Button>
      </div>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={eyebrow}>{label.toUpperCase()}</div>
      <div style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-primary)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
        {value}
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div style={{ fontFamily: "var(--font-display)", fontSize: "24px", fontWeight: 700, color: "var(--color-brand-primary)", lineHeight: 1.1 }}>
        {value}
      </div>
      <div style={eyebrow}>{label}</div>
    </div>
  );
}

/** `2026-03-12` → `12 Mar 2026`, read as a calendar day rather than an instant. */
function formatDay(date: string): string {
  return new Date(`${date}T12:00:00.000Z`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const eyebrow: React.CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: "var(--text-meta-size)",
  letterSpacing: "var(--text-meta-tracking)",
  color: "var(--color-text-muted)",
};

const selectStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "var(--border-default)",
  borderRadius: "var(--radius-sm)",
  fontFamily: "var(--font-body)",
  fontSize: "var(--text-label-size)",
  color: "var(--color-text-primary)",
  background: "var(--color-bg-page)",
  outline: "none",
  boxSizing: "border-box",
  cursor: "pointer",
  transition: "var(--transition-colors)",
};
