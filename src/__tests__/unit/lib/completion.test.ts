import { describe, expect, it } from "vitest";
import {
  completionKeys,
  isCompleted,
  isFinalScheduledWorkout,
  localDayKey,
  safeTimeZone,
} from "@/lib/schedule/completion";

/**
 * Regression test for the calendar showing a finished session as still to do.
 *
 * ScheduledSession.date is a local calendar day; WorkoutLog.date is a UTC
 * timestamp. Comparing them by slicing the timestamp compares a UTC day against
 * a local one, which fails for anyone far enough from UTC.
 *
 * The live case: a workout logged 06:54 on 13 Aug in Sydney is stored as
 * 2026-08-12T20:54Z, so the session scheduled for the 13th never matched.
 */

const SYDNEY = "Australia/Sydney";
const SESSION = "sess-1";

describe("localDayKey", () => {
  it("returns the local day, not the UTC one, for an early-morning session", () => {
    // The exact failing row from production.
    expect(localDayKey("2026-08-12T20:54:00.000Z", SYDNEY)).toBe("2026-08-13");
    expect(localDayKey("2026-08-12T20:54:00.000Z", null)).toBe("2026-08-12");
  });

  it("handles the other direction — a late session west of UTC", () => {
    // 21:30 on the 13th in Los Angeles is already the 14th in UTC.
    expect(localDayKey("2026-08-14T04:30:00.000Z", "America/Los_Angeles")).toBe("2026-08-13");
  });

  it("agrees with UTC for an athlete at UTC", () => {
    expect(localDayKey("2026-08-13T09:00:00.000Z", "UTC")).toBe("2026-08-13");
  });

  it("pads month and day to a stable YYYY-MM-DD", () => {
    expect(localDayKey("2026-01-05T12:00:00.000Z", "UTC")).toBe("2026-01-05");
  });

  it("falls back to UTC on an unknown zone rather than throwing", () => {
    expect(localDayKey("2026-08-12T20:54:00.000Z", "Mars/Olympus_Mons")).toBe("2026-08-12");
  });

  it("degrades on an unparseable timestamp rather than throwing", () => {
    // Falls back to the raw leading characters — junk in, junk out, but no throw
    // and no key that could accidentally collide with a real day.
    expect(localDayKey("not-a-date", SYDNEY)).toBe("not-a-date");
    expect(localDayKey("2026-13-45T99:00:00Z", SYDNEY)).toBe("2026-13-45");
  });
});

describe("completionKeys / isCompleted", () => {
  const logs = [{ sessionId: SESSION, date: "2026-08-12T20:54:00.000Z" }];

  it("marks the scheduled day complete for a morning session in Sydney", () => {
    const keys = completionKeys(logs, SYDNEY);
    expect(isCompleted(keys, SESSION, "2026-08-13")).toBe(true);
  });

  it("reproduces the bug when no zone is supplied", () => {
    const keys = completionKeys(logs, null);
    expect(isCompleted(keys, SESSION, "2026-08-13")).toBe(false);
    expect(isCompleted(keys, SESSION, "2026-08-12")).toBe(true);
  });

  it("does not mark a different session complete", () => {
    const keys = completionKeys(logs, SYDNEY);
    expect(isCompleted(keys, "sess-2", "2026-08-13")).toBe(false);
  });

  it("only marks the day actually trained, so a weekly repeat stays honest", () => {
    const keys = completionKeys(logs, SYDNEY);
    expect(isCompleted(keys, SESSION, "2026-08-20")).toBe(false);
  });

  it("tolerates a full ISO string arriving as the scheduled date", () => {
    const keys = completionKeys(logs, SYDNEY);
    expect(isCompleted(keys, SESSION, "2026-08-13T00:00:00.000Z")).toBe(true);
  });

  it("skips malformed rows instead of producing junk keys", () => {
    const keys = completionKeys(
      [
        { sessionId: SESSION, date: "2026-08-12T20:54:00.000Z" },
        { sessionId: "", date: "2026-08-13T00:00:00.000Z" },
        { sessionId: "sess-3", date: "" },
      ] as Array<{ sessionId: string; date: string }>,
      SYDNEY,
    );
    expect(keys.size).toBe(1);
  });

  it("handles no logs at all", () => {
    expect(completionKeys(null, SYDNEY).size).toBe(0);
    expect(completionKeys([], SYDNEY).size).toBe(0);
  });
});

describe("isFinalScheduledWorkout", () => {
  const SESSION_A = "sess-a";
  const SESSION_B = "sess-b";
  const SCHEDULE = [
    { sessionId: SESSION_A, date: "2026-08-13" },
    { sessionId: SESSION_B, date: "2026-08-15" },
  ];

  it("is false while any scheduled slot is still unlogged", () => {
    const loggedKeys = completionKeys([{ sessionId: SESSION_A, date: "2026-08-13T04:00:00.000Z" }], SYDNEY);
    expect(isFinalScheduledWorkout(SCHEDULE, loggedKeys, SESSION_A, "2026-08-13")).toBe(false);
  });

  it("is true once the just-logged slot is the last one still due", () => {
    // 04:00 UTC is mid-afternoon in Sydney (UTC+10 in August) — safely the
    // same local calendar day, unlike the 20:00 UTC used elsewhere in this
    // file, which rolls over to the next one.
    const loggedKeys = completionKeys(
      [
        { sessionId: SESSION_A, date: "2026-08-13T04:00:00.000Z" },
        { sessionId: SESSION_B, date: "2026-08-15T04:00:00.000Z" },
      ],
      SYDNEY,
    );
    expect(isFinalScheduledWorkout(SCHEDULE, loggedKeys, SESSION_B, "2026-08-15")).toBe(true);
  });

  it("is false for an empty schedule — e.g. a program already completed/archived", () => {
    const loggedKeys = completionKeys([{ sessionId: SESSION_A, date: "2026-08-13T04:00:00.000Z" }], SYDNEY);
    expect(isFinalScheduledWorkout([], loggedKeys, SESSION_A, "2026-08-13")).toBe(false);
  });

  it("is false for an extra repeat logged on a day nothing was scheduled", () => {
    // Everything on the real calendar is done, but this log doesn't match any
    // of those slots — e.g. "Do this session again" after the block finished.
    const loggedKeys = completionKeys(
      [
        { sessionId: SESSION_A, date: "2026-08-13T04:00:00.000Z" },
        { sessionId: SESSION_B, date: "2026-08-15T04:00:00.000Z" },
        { sessionId: SESSION_A, date: "2026-08-22T04:00:00.000Z" },
      ],
      SYDNEY,
    );
    expect(isFinalScheduledWorkout(SCHEDULE, loggedKeys, SESSION_A, "2026-08-22")).toBe(false);
  });
});

describe("safeTimeZone", () => {
  it("accepts real IANA zones", () => {
    for (const z of ["Australia/Sydney", "UTC", "America/Argentina/Buenos_Aires", "Etc/GMT+10"]) {
      expect(safeTimeZone(z)).toBe(z);
    }
  });

  it("rejects anything that isn't a zone — this is untrusted query input", () => {
    for (const bad of [null, undefined, "", "'; DROP TABLE", "<script>", "a".repeat(65), "../../etc"]) {
      expect(safeTimeZone(bad as string | null)).toBeNull();
    }
  });

  it("rejects a well-formed but unknown zone", () => {
    expect(safeTimeZone("Mars/Olympus_Mons")).toBeNull();
  });
});
