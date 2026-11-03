import { describe, expect, it } from "vitest";
import { parseMalvernFcReply } from "@/lib/malvern-fc-reply";

describe("parseMalvernFcReply", () => {
  it("reads the athlete count and the focus after it", () => {
    expect(parseMalvernFcReply("3, lower body focus")).toEqual({ ok: true, athletes: 3, focus: "lower body focus" });
  });

  it("strips leading punctuation and whitespace between the count and the focus", () => {
    expect(parseMalvernFcReply("4 - upper body")).toEqual({ ok: true, athletes: 4, focus: "upper body" });
    expect(parseMalvernFcReply("4:   conditioning")).toEqual({ ok: true, athletes: 4, focus: "conditioning" });
  });

  it("defaults the focus when nothing follows the number", () => {
    expect(parseMalvernFcReply("3")).toEqual({ ok: true, athletes: 3, focus: "(no particular focus given)" });
  });

  it("finds the count even when it isn't the first word", () => {
    expect(parseMalvernFcReply("there will be 4 of us, legs")).toEqual({ ok: true, athletes: 4, focus: "of us, legs" });
  });

  it("fails when there's no number at all", () => {
    const result = parseMalvernFcReply("whoever shows up");
    expect(result.ok).toBe(false);
  });

  it("rejects an athlete count below the configured minimum", () => {
    const result = parseMalvernFcReply("1, solo session", { athletesMin: 2, athletesMax: 4 });
    expect(result).toEqual({ ok: false, reason: "1 athletes is below the minimum of 2." });
  });

  it("rejects an athlete count above the configured maximum", () => {
    const result = parseMalvernFcReply("8, big group", { athletesMin: 2, athletesMax: 4 });
    expect(result).toEqual({ ok: false, reason: "8 athletes is above the maximum of 4." });
  });

  it("accepts a count within range", () => {
    expect(parseMalvernFcReply("3, usual", { athletesMin: 2, athletesMax: 4 }).ok).toBe(true);
  });

  it("skips the range check entirely when no range is given", () => {
    expect(parseMalvernFcReply("99, huge group").ok).toBe(true);
  });
});
