/** Shared types for the workout-history importer (Google Sheets / Excel CSV). */

/** The unit the source sheet records load in. Everything is stored as kg. */
export type Unit = "kg" | "lb";

/**
 * How to read an ambiguous numeric date like `03/04/2026`.
 * `iso` = unambiguous YYYY-MM-DD, so order is fixed.
 */
export type DateOrder = "dmy" | "mdy" | "iso";

/** Which source column each required field was found in. */
export type ColumnMap = {
  exercise: string;
  date: string;
  reps: string;
  weight: string;
};

/** One logged set, normalised out of a source row. */
export type ParsedSet = {
  /** 1-based row number in the source file, including the header. For error reporting. */
  rowNumber: number;
  exerciseName: string;
  /** Always `YYYY-MM-DD`. */
  date: string;
  reps: number;
  /** In the source file's unit — converted to kg at commit time. */
  weight: number;
};

/** A row that could not be turned into a set, and why. */
export type ParseIssue = {
  rowNumber: number;
  reason: string;
};

export type ParseResult = {
  sets: ParsedSet[];
  issues: ParseIssue[];
  columns: ColumnMap;
  /** How dates were read. Surfaced in the UI so a misread is visible before import. */
  dateOrder: DateOrder;
  /** True when no row could disambiguate D/M from M/D — the UI offers a toggle. */
  dateOrderAmbiguous: boolean;
};

/** Thrown for problems with the file as a whole (vs. a single bad row). */
export class ImportFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportFormatError";
  }
}
