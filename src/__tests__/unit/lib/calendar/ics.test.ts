import { describe, expect, it } from "vitest";
import { buildIcs } from "@/lib/calendar/ics";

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
});
