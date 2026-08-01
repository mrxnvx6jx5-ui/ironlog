import { describe, expect, it } from "vitest";
import {
  MAX_ROWS,
  detectDateOrder,
  detectDelimiter,
  mapColumns,
  normaliseHeader,
  parseDate,
  parseReps,
  parseWeight,
  parseWorkoutSheet,
  splitDelimited,
  toKg,
} from "@/lib/history/import/parse";
import { ImportFormatError } from "@/lib/history/import/types";

describe("toKg", () => {
  it("passes kg through untouched", () => {
    expect(toKg(100, "kg")).toBe(100);
    expect(toKg(62.5, "kg")).toBe(62.5);
  });

  it("converts pounds and rounds to one decimal", () => {
    expect(toKg(225, "lb")).toBeCloseTo(102.1, 5);
    expect(toKg(45, "lb")).toBeCloseTo(20.4, 5);
  });
});

describe("detectDelimiter", () => {
  it("defaults to comma", () => {
    expect(detectDelimiter("a,b,c\n1,2,3")).toBe(",");
  });

  it("detects tabs and semicolons", () => {
    expect(detectDelimiter("a\tb\tc\n1\t2\t3")).toBe("\t");
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
  });

  it("ignores delimiters inside quoted headers", () => {
    // One real comma; the quoted header contains two more that must not count.
    expect(detectDelimiter('"Bench, Barbell, Flat"\tReps')).toBe("\t");
  });
});

describe("splitDelimited", () => {
  it("splits simple rows", () => {
    expect(splitDelimited("a,b\n1,2", ",")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("honours quoted fields containing the delimiter and newlines", () => {
    const rows = splitDelimited('name,note\n"Bench, Barbell","line1\nline2"', ",");
    expect(rows[1]).toEqual(["Bench, Barbell", "line1\nline2"]);
  });

  it('unescapes doubled quotes', () => {
    expect(splitDelimited('a\n"He said ""hi"""', ",")[1]).toEqual(['He said "hi"']);
  });

  it("strips a UTF-8 BOM from the first header", () => {
    expect(splitDelimited("﻿Exercise,Reps\nSquat,5", ",")[0]).toEqual(["Exercise", "Reps"]);
  });

  it("handles CRLF and a missing trailing newline", () => {
    expect(splitDelimited("a,b\r\n1,2", ",")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("drops entirely blank rows", () => {
    expect(splitDelimited("a,b\n\n1,2\n , \n", ",")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("normaliseHeader", () => {
  it("lowercases and drops bracketed units", () => {
    expect(normaliseHeader("Weight (kg)")).toBe("weight");
    expect(normaliseHeader("  Exercise_Name ")).toBe("exercise name");
  });
});

describe("mapColumns", () => {
  it("maps the four required fields from common spellings", () => {
    expect(mapColumns(["Date", "Exercise", "Reps", "Weight (kg)"])).toEqual({
      date: "Date",
      exercise: "Exercise",
      reps: "Reps",
      weight: "Weight (kg)",
    });
  });

  it("accepts alternative names", () => {
    const map = mapColumns(["Day", "Movement", "Repetitions", "Load"]);
    expect(map.exercise).toBe("Movement");
    expect(map.weight).toBe("Load");
  });

  it("throws naming every missing column", () => {
    expect(() => mapColumns(["Exercise", "Reps"])).toThrow(ImportFormatError);
    expect(() => mapColumns(["Exercise", "Reps"])).toThrow(/date, weight/);
  });
});

describe("detectDateOrder", () => {
  it("detects day-first when a first component exceeds 12", () => {
    expect(detectDateOrder(["13/04/2026", "01/02/2026"])).toEqual({
      order: "dmy",
      ambiguous: false,
    });
  });

  it("detects month-first when a second component exceeds 12", () => {
    expect(detectDateOrder(["04/13/2026", "01/02/2026"])).toEqual({
      order: "mdy",
      ambiguous: false,
    });
  });

  it("reports ambiguity when nothing settles it and falls back to the preference", () => {
    expect(detectDateOrder(["01/02/2026", "03/04/2026"])).toEqual({
      order: "dmy",
      ambiguous: true,
    });
    expect(detectDateOrder(["01/02/2026"], "mdy")).toEqual({ order: "mdy", ambiguous: true });
  });

  it("reports iso when the column is unambiguous ISO", () => {
    expect(detectDateOrder(["2026-03-12", "2026-04-01"])).toEqual({
      order: "iso",
      ambiguous: false,
    });
  });

  it("falls back to the preference when there are no dates at all", () => {
    expect(detectDateOrder(["", "n/a"])).toEqual({ order: "dmy", ambiguous: false });
  });

  it("treats a column mixing both orders as ambiguous", () => {
    expect(detectDateOrder(["13/04/2026", "04/13/2026"])).toEqual({
      order: "dmy",
      ambiguous: true,
    });
  });
});

describe("parseDate", () => {
  it("parses ISO regardless of the detected order", () => {
    expect(parseDate("2026-03-12", "mdy")).toBe("2026-03-12");
    expect(parseDate("2026/3/5", "dmy")).toBe("2026-03-05");
  });

  it("parses numeric triples per the given order", () => {
    expect(parseDate("03/04/2026", "dmy")).toBe("2026-04-03");
    expect(parseDate("03/04/2026", "mdy")).toBe("2026-03-04");
  });

  it("expands two-digit years", () => {
    expect(parseDate("01/02/26", "dmy")).toBe("2026-02-01");
    expect(parseDate("01/02/95", "dmy")).toBe("1995-02-01");
  });

  it("parses textual dates in both orders", () => {
    expect(parseDate("12 Mar 2026", "dmy")).toBe("2026-03-12");
    expect(parseDate("12 March 2026", "dmy")).toBe("2026-03-12");
    expect(parseDate("Mar 12, 2026", "dmy")).toBe("2026-03-12");
  });

  it("rejects impossible and unreadable dates", () => {
    expect(parseDate("31/02/2026", "dmy")).toBeNull();
    expect(parseDate("2026-13-01", "iso")).toBeNull();
    expect(parseDate("last tuesday", "dmy")).toBeNull();
    expect(parseDate("", "dmy")).toBeNull();
    expect(parseDate("12 Smarch 2026", "dmy")).toBeNull();
  });
});

describe("parseReps", () => {
  it("parses plain and suffixed counts", () => {
    expect(parseReps("8")).toBe(8);
    expect(parseReps(" 12 reps ")).toBe(12);
  });

  it("rejects ranges, zero, and junk", () => {
    // A range is a prescription, not a record of what was performed.
    expect(parseReps("8-10")).toBeNull();
    expect(parseReps("0")).toBeNull();
    expect(parseReps("")).toBeNull();
    expect(parseReps("AMRAP")).toBeNull();
  });
});

describe("parseWeight", () => {
  it("parses plain, decimal, and unit-suffixed loads", () => {
    expect(parseWeight("100")).toBe(100);
    expect(parseWeight("62.5")).toBe(62.5);
    expect(parseWeight("225 lbs")).toBe(225);
    expect(parseWeight("1,000")).toBe(1000);
  });

  it("treats blank and bodyweight markers as zero", () => {
    expect(parseWeight("")).toBe(0);
    expect(parseWeight("BW")).toBe(0);
    expect(parseWeight("bodyweight")).toBe(0);
    expect(parseWeight("-")).toBe(0);
  });

  it("rejects junk and out-of-range values", () => {
    expect(parseWeight("heavy")).toBeNull();
    expect(parseWeight("99999")).toBeNull();
  });
});

describe("parseWorkoutSheet", () => {
  const sheet = [
    "Date,Exercise,Reps,Weight (kg)",
    "2026-03-12,Back Squat,5,100",
    "2026-03-12,Back Squat,5,102.5",
    "2026-03-14,BB Bench,8,80",
  ].join("\n");

  it("parses a well-formed sheet", () => {
    const result = parseWorkoutSheet(sheet);
    expect(result.sets).toHaveLength(3);
    expect(result.issues).toHaveLength(0);
    expect(result.dateOrder).toBe("iso");
    expect(result.sets[0]).toEqual({
      rowNumber: 2,
      exerciseName: "Back Squat",
      date: "2026-03-12",
      reps: 5,
      weight: 100,
    });
  });

  it("reports unreadable rows individually with their source row number", () => {
    const withBadRows = [
      "Date,Exercise,Reps,Weight",
      "2026-03-12,Back Squat,5,100",
      "not-a-date,Back Squat,5,100",
      "2026-03-12,,5,100",
      "2026-03-12,Back Squat,AMRAP,100",
      "2026-03-12,Back Squat,5,heavy",
    ].join("\n");

    const result = parseWorkoutSheet(withBadRows);
    expect(result.sets).toHaveLength(1);
    expect(result.issues.map((i) => i.rowNumber)).toEqual([3, 4, 5, 6]);
    expect(result.issues[0].reason).toMatch(/date/i);
    expect(result.issues[1].reason).toMatch(/exercise name/i);
    expect(result.issues[2].reason).toMatch(/reps/i);
    expect(result.issues[3].reason).toMatch(/weight/i);
  });

  it("honours the date-order preference for ambiguous files and flags it", () => {
    const ambiguous = ["Date,Exercise,Reps,Weight", "03/04/2026,Squat,5,100"].join("\n");

    expect(parseWorkoutSheet(ambiguous).sets[0].date).toBe("2026-04-03");
    expect(parseWorkoutSheet(ambiguous).dateOrderAmbiguous).toBe(true);
    expect(parseWorkoutSheet(ambiguous, { dateOrder: "mdy" }).sets[0].date).toBe("2026-03-04");
  });

  it("handles tab-separated exports", () => {
    const tsv = ["Date\tExercise\tReps\tWeight", "2026-03-12\tBack Squat\t5\t100"].join("\n");
    expect(parseWorkoutSheet(tsv).sets).toHaveLength(1);
  });

  it("throws on an empty file, a missing column, and an oversized file", () => {
    expect(() => parseWorkoutSheet("")).toThrow(/empty/i);
    expect(() => parseWorkoutSheet("Exercise,Reps\nSquat,5")).toThrow(ImportFormatError);

    const huge = ["Date,Exercise,Reps,Weight"]
      .concat(Array.from({ length: MAX_ROWS + 1 }, () => "2026-03-12,Squat,5,100"))
      .join("\n");
    expect(() => parseWorkoutSheet(huge)).toThrow(/up to/i);
  });
});
