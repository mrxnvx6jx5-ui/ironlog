import { describe, expect, it } from "vitest";
import { buildIcs, buildIcsFeed } from "@/lib/calendar/ics";

describe("buildIcs", () => {
  const base = {
    uid: "abc@ironlog",
    title: "Push Day — Hypertrophy Block",
    description: "Push Day\n\nMain\n• Bench Press — 4×5",
    date: "2026-07-14",
    dtstamp: "20260714T120000Z",
  };

  it("emits an all-day VEVENT with DTSTART and exclusive next-day DTEND", () => {
    const ics = buildIcs(base);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("UID:abc@ironlog");
    expect(ics).toContain("DTSTAMP:20260714T120000Z");
    expect(ics).toContain("DTSTART;VALUE=DATE:20260714");
    expect(ics).toContain("DTEND;VALUE=DATE:20260715");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("rolls DTEND across month boundaries", () => {
    expect(buildIcs({ ...base, date: "2026-07-31" })).toContain("DTEND;VALUE=DATE:20260801");
    expect(buildIcs({ ...base, date: "2026-12-31" })).toContain("DTEND;VALUE=DATE:20270101");
  });

  it("escapes commas and newlines in TEXT properties", () => {
    const ics = buildIcs(base);
    // Newlines become literal \n; the SUMMARY em dash stays intact.
    expect(ics).toContain("DESCRIPTION:Push Day\\n\\nMain\\n• Bench Press — 4×5");
    const withSpecials = buildIcs({ ...base, title: "A; B, C\\D" });
    expect(withSpecials).toContain("SUMMARY:A\\; B\\, C\\\\D");
  });

  it("uses CRLF line endings", () => {
    expect(buildIcs(base)).toContain("\r\n");
  });

  it("folds content lines longer than 75 octets, continuations prefixed with a space", () => {
    // 300 chars of description → one 75-char line plus 74-char continuations.
    const ics = buildIcs({ ...base, description: "x".repeat(300) });
    const folded = ics.split("\r\n").filter((l) => l.startsWith("DESCRIPTION:") || l.startsWith(" x"));
    expect(folded[0]).toHaveLength(75);
    expect(folded.slice(1).every((l) => l.startsWith(" "))).toBe(true);
    expect(folded.every((l) => l.length <= 75)).toBe(true);
    // Unfolding (drop CRLF + leading space) must round-trip to the original.
    expect(folded.join("").replace(/^DESCRIPTION:/, "").replace(/ /g, "")).toBe("x".repeat(300));
  });

  it("leaves a line of exactly 75 octets unfolded", () => {
    const desc = "y".repeat(75 - "DESCRIPTION:".length);
    const line = buildIcs({ ...base, description: desc }).split("\r\n").find((l) => l.startsWith("DESCRIPTION:"));
    expect(line).toHaveLength(75);
    expect(line).toBe(`DESCRIPTION:${desc}`);
  });

  it("folds a line whose remainder is shorter than a full continuation", () => {
    // 80 chars → a 75-char head and one short (<74) continuation.
    const ics = buildIcs({ ...base, description: "z".repeat(80) });
    const lines = ics.split("\r\n");
    const head = lines.findIndex((l) => l.startsWith("DESCRIPTION:"));
    expect(lines[head]).toHaveLength(75);
    expect(lines[head + 1]).toBe(" " + "z".repeat(80 - (75 - "DESCRIPTION:".length)));
  });
});

describe("buildIcsFeed", () => {
  const ev = (n: number) => ({
    uid: `s${n}@ironlog`,
    title: `Session ${n}`,
    description: `Session ${n} body`,
    date: `2026-07-2${n}`,
    dtstamp: "20260722T120000Z",
  });

  it("wraps a single event identically to buildIcs", () => {
    expect(buildIcsFeed([ev(1)])).toBe(buildIcs(ev(1)));
  });

  it("emits one VEVENT per session inside a single VCALENDAR", () => {
    const ics = buildIcsFeed([ev(1), ev(2), ev(3)]);
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/END:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(3);
    expect(ics).toContain("UID:s1@ironlog");
    expect(ics).toContain("UID:s3@ironlog");
    // Every VEVENT closes before the calendar does.
    expect(ics.lastIndexOf("END:VEVENT")).toBeLessThan(ics.indexOf("END:VCALENDAR"));
  });

  it("still produces a valid empty calendar for no events", () => {
    const ics = buildIcsFeed([]);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).not.toContain("BEGIN:VEVENT");
  });
});
