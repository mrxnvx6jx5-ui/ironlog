/**
 * Parse a delimited workout-history export (Google Sheets → File → Download →
 * CSV, or the equivalent from Excel / Numbers) into normalised sets.
 *
 * Deliberately dependency-free: this is RFC 4180 CSV plus tab/semicolon
 * delimiters, which is what every spreadsheet exports. Nothing here touches the
 * database — it turns text into `ParsedSet[]` and a list of rows it couldn't
 * read, so the UI can show a preview before anything is written.
 */

import {
  ImportFormatError,
  type ColumnMap,
  type DateOrder,
  type ParseIssue,
  type ParseResult,
  type ParsedSet,
  type Unit,
} from "./types";

/** 1 lb in kg, exact by definition. */
const LB_TO_KG = 0.45359237;

/** Convert a source-unit load to the kg the database stores. */
export function toKg(value: number, unit: Unit): number {
  const kg = unit === "lb" ? value * LB_TO_KG : value;
  // One decimal is the precision the rest of the app works in (see round1).
  return Math.round(kg * 10) / 10;
}

/* ------------------------------------------------------------------ *
 * Delimited-text splitting
 * ------------------------------------------------------------------ */

/** Pick the delimiter that yields the most columns on the first line. */
export function detectDelimiter(text: string): string {
  const firstLine = text.slice(0, text.indexOf("\n") === -1 ? text.length : text.indexOf("\n"));
  const candidates = [",", "\t", ";"];
  let best = ",";
  let bestCount = 0;
  for (const d of candidates) {
    // Count only delimiters outside quotes — a quoted "Bench, Barbell" isn't a split.
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === d && !inQuotes) count++;
    }
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Split delimited text into rows of fields, honouring RFC 4180 quoting:
 * quoted fields may contain the delimiter, newlines, and `""` escaped quotes.
 */
export function splitDelimited(text: string, delimiter: string): string[][] {
  // Strip a UTF-8 BOM — Excel writes one and it corrupts the first header.
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++; // consume the escape
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }

  // Flush the trailing field/row (files often lack a final newline).
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop rows that are entirely empty (trailing blank lines, spacer rows).
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/* ------------------------------------------------------------------ *
 * Header mapping
 * ------------------------------------------------------------------ */

/** Accepted header spellings, in priority order, normalised to lowercase. */
const HEADER_ALIASES: Record<keyof ColumnMap, string[]> = {
  exercise: ["exercise", "exercise name", "name", "movement", "lift", "workout"],
  date: ["date", "workout date", "day", "performed", "performed at", "session date"],
  reps: ["reps", "rep", "repetitions", "rep count", "quantity"],
  weight: ["weight", "load", "kg", "kgs", "lb", "lbs", "weight kg", "weight lb", "mass"],
};

/** Lowercase, collapse whitespace, and drop bracketed units: `Weight (kg)` → `weight`. */
export function normaliseHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Find which source column holds each required field.
 * Throws `ImportFormatError` naming the missing fields — the UI shows it verbatim.
 */
export function mapColumns(header: string[]): ColumnMap {
  const normalised = header.map(normaliseHeader);
  const found: Partial<ColumnMap> = {};

  for (const field of Object.keys(HEADER_ALIASES) as (keyof ColumnMap)[]) {
    for (const alias of HEADER_ALIASES[field]) {
      const idx = normalised.indexOf(alias);
      if (idx !== -1) {
        found[field] = header[idx];
        break;
      }
    }
  }

  const missing = (Object.keys(HEADER_ALIASES) as (keyof ColumnMap)[]).filter((f) => !found[f]);
  if (missing.length > 0) {
    throw new ImportFormatError(
      `Missing column${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}. ` +
        `Found: ${header.filter((h) => h.trim()).join(", ") || "(no headers)"}.`,
    );
  }
  return found as ColumnMap;
}

/* ------------------------------------------------------------------ *
 * Field parsing
 * ------------------------------------------------------------------ */

const MONTHS = [
  "jan", "feb", "mar", "apr", "may", "jun",
  "jul", "aug", "sep", "oct", "nov", "dec",
];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** True when y/m/d form a real calendar date (rejects 31 Feb). */
function isRealDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || y < 1900 || y > 2999) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Decide whether ambiguous `a/b/yyyy` dates are day-first or month-first by
 * looking at the whole column: a value >12 in either position settles it.
 *
 * Returns the detected order plus whether it was actually determinable — when
 * every date could be read either way the caller's preference is used and the
 * UI surfaces a toggle rather than silently guessing.
 */
export function detectDateOrder(
  values: string[],
  preference: Exclude<DateOrder, "iso"> = "dmy",
): { order: DateOrder; ambiguous: boolean } {
  let sawIso = false;
  let firstOver12 = false;
  let secondOver12 = false;
  let sawNumericTriple = false;

  for (const raw of values) {
    const v = raw.trim();
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(v)) {
      sawIso = true;
      continue;
    }
    const m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (!m) continue;
    sawNumericTriple = true;
    if (Number(m[1]) > 12) firstOver12 = true;
    if (Number(m[2]) > 12) secondOver12 = true;
  }

  // Nothing ambiguous to resolve — the file is ISO (or has no numeric dates).
  if (!sawNumericTriple) return { order: sawIso ? "iso" : preference, ambiguous: false };
  // A value >12 in one position proves the other is the month.
  if (firstOver12 && !secondOver12) return { order: "dmy", ambiguous: false };
  if (secondOver12 && !firstOver12) return { order: "mdy", ambiguous: false };
  // Both >12 somewhere means the column mixes formats; fall back to preference.
  return { order: preference, ambiguous: true };
}

/**
 * Parse one date cell to `YYYY-MM-DD`, or null if unreadable.
 * Handles ISO, numeric d/m/y in either order, and `12 Mar 2026` / `Mar 12, 2026`.
 */
export function parseDate(raw: string, order: DateOrder): string | null {
  const v = raw.trim();
  if (!v) return null;

  // ISO — always unambiguous, regardless of the detected order.
  const iso = v.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) {
    const [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    return isRealDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
  }

  // Numeric triple, read per the detected order.
  const num = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (num) {
    let y = Number(num[3]);
    if (y < 100) y += y < 70 ? 2000 : 1900; // 2-digit years
    const a = Number(num[1]);
    const b = Number(num[2]);
    const [d, m] = order === "mdy" ? [b, a] : [a, b];
    return isRealDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
  }

  // `12 Mar 2026` / `12 March 2026`
  const dmy = v.match(/^(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})$/);
  if (dmy) {
    const m = MONTHS.indexOf(dmy[2].slice(0, 3).toLowerCase()) + 1;
    const d = Number(dmy[1]);
    const y = Number(dmy[3]);
    return m > 0 && isRealDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
  }

  // `Mar 12, 2026` / `March 12 2026`
  const mdy = v.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdy) {
    const m = MONTHS.indexOf(mdy[1].slice(0, 3).toLowerCase()) + 1;
    const d = Number(mdy[2]);
    const y = Number(mdy[3]);
    return m > 0 && isRealDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
  }

  return null;
}

/** Parse a rep count. Accepts `8`, `8 reps`, ` 8 `. Rejects 0, negatives, ranges. */
export function parseReps(raw: string): number | null {
  const v = raw.trim();
  if (!v) return null;
  // A range ("8-10") is a prescription, not a record of what was done.
  if (/^\d+\s*[-–]\s*\d+$/.test(v)) return null;
  const m = v.match(/^(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 && n <= 1000 ? n : null;
}

/**
 * Parse a load. Accepts `100`, `100kg`, `62.5`, `225 lbs`, and treats blank,
 * `BW`, and `bodyweight` as 0 (an unloaded set is still a real set).
 */
export function parseWeight(raw: string): number | null {
  const v = raw.trim();
  if (!v) return 0;
  if (/^(bw|bodyweight|body\s*weight|-)$/i.test(v)) return 0;
  const m = v.replace(/,/g, "").match(/^(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 0 && n <= 10000 ? n : null;
}

/* ------------------------------------------------------------------ *
 * Top-level parse
 * ------------------------------------------------------------------ */

export type ParseOptions = {
  /** How to read ambiguous numeric dates when the file can't settle it. */
  dateOrder?: Exclude<DateOrder, "iso">;
};

/** Rows above this are rejected outright rather than bogging down the browser. */
export const MAX_ROWS = 20_000;

/**
 * Turn a CSV/TSV export into sets plus per-row issues.
 * Throws `ImportFormatError` only when the file as a whole is unusable
 * (no header, missing required columns, too large).
 */
export function parseWorkoutSheet(text: string, options: ParseOptions = {}): ParseResult {
  const delimiter = detectDelimiter(text);
  const rows = splitDelimited(text, delimiter);

  if (rows.length === 0) throw new ImportFormatError("The file is empty.");
  if (rows.length - 1 > MAX_ROWS) {
    throw new ImportFormatError(
      `That file has ${rows.length - 1} rows. The importer handles up to ${MAX_ROWS.toLocaleString()} at a time.`,
    );
  }

  const header = rows[0];
  const columns = mapColumns(header);
  const indexOf = (name: string) => header.indexOf(name);
  const iEx = indexOf(columns.exercise);
  const iDate = indexOf(columns.date);
  const iReps = indexOf(columns.reps);
  const iWeight = indexOf(columns.weight);

  const body = rows.slice(1);
  const { order, ambiguous } = detectDateOrder(
    body.map((r) => r[iDate] ?? ""),
    options.dateOrder ?? "dmy",
  );

  const sets: ParsedSet[] = [];
  const issues: ParseIssue[] = [];

  body.forEach((row, i) => {
    const rowNumber = i + 2; // 1-based, and row 1 is the header
    const exerciseName = (row[iEx] ?? "").trim();
    const date = parseDate(row[iDate] ?? "", order);
    const reps = parseReps(row[iReps] ?? "");
    const weight = parseWeight(row[iWeight] ?? "");

    if (!exerciseName) {
      issues.push({ rowNumber, reason: "No exercise name" });
      return;
    }
    if (!date) {
      issues.push({ rowNumber, reason: `Unreadable date: "${(row[iDate] ?? "").trim()}"` });
      return;
    }
    if (reps === null) {
      issues.push({ rowNumber, reason: `Unreadable reps: "${(row[iReps] ?? "").trim()}"` });
      return;
    }
    if (weight === null) {
      issues.push({ rowNumber, reason: `Unreadable weight: "${(row[iWeight] ?? "").trim()}"` });
      return;
    }

    sets.push({ rowNumber, exerciseName, date, reps, weight });
  });

  return { sets, issues, columns, dateOrder: order, dateOrderAmbiguous: ambiguous };
}
