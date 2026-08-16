import { describe, expect, it } from "vitest";
import { PRIMARY_ATHLETE_EMAIL, isPrimaryAthlete } from "@/lib/coaching/primary-athlete";

describe("isPrimaryAthlete", () => {
  it("matches the configured address", () => {
    expect(isPrimaryAthlete(PRIMARY_ATHLETE_EMAIL)).toBe(true);
  });

  it("ignores case and surrounding space — Clerk keeps what the user typed", () => {
    expect(isPrimaryAthlete(PRIMARY_ATHLETE_EMAIL.toUpperCase())).toBe(true);
    expect(isPrimaryAthlete(` ${PRIMARY_ATHLETE_EMAIL} `)).toBe(true);
  });

  it("does not match anyone else", () => {
    for (const e of [null, undefined, "", "someone@else.com", "hamish.ridland@gmail.com"]) {
      expect(isPrimaryAthlete(e)).toBe(false);
    }
  });

  it("does not match on a prefix", () => {
    expect(isPrimaryAthlete("hamish.ridland@icloud.com.au")).toBe(false);
  });
});
