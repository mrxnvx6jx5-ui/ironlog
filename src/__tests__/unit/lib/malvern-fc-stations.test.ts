import { describe, expect, it } from "vitest";
import { checkStationClashes, expandEquipmentIds, type StationsSidecar } from "@/lib/malvern-fc-stations";
import type { MalvernFcEquipmentItem } from "@/lib/malvern-fc-rules";

/** The seed equipment list's relevant rows — real ids/flags from the Malvern FC rules seed. */
const EQUIPMENT: MalvernFcEquipmentItem[] = [
  { id: "rack", name: "Rack", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
  { id: "barbell", name: "Barbell", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" },
  { id: "jhooks", name: "J-hooks", quantity: 1, singleUser: true, requiresRack: true, requires: ["barbell"], notes: "" },
  { id: "pullup", name: "Pull-up bar", quantity: 1, singleUser: true, requiresRack: true, requires: [], notes: "" },
  { id: "trx", name: "TRX", quantity: 1, singleUser: true, requiresRack: true, requires: [], notes: "" },
  { id: "landmine", name: "Landmine", quantity: 1, singleUser: true, requiresRack: false, requires: ["barbell"], notes: "" },
  { id: "dumbbells", name: "Dumbbells", quantity: 4, singleUser: false, requiresRack: false, requires: [], notes: "" },
];
const byId = new Map(EQUIPMENT.map((e) => [e.id, e]));

function session(exercises: Array<{ section: string; name: string }>) {
  const bySection = new Map<string, { name: string }[]>();
  for (const e of exercises) {
    const list = bySection.get(e.section) ?? [];
    list.push({ name: e.name });
    bySection.set(e.section, list);
  }
  return { sections: [...bySection.entries()].map(([name, exs]) => ({ name, exercises: exs })) };
}

function stations(blocks: StationsSidecar["blocks"]): StationsSidecar {
  return { blocks };
}

describe("expandEquipmentIds", () => {
  it("includes the item itself and nothing else when it has no dependencies", () => {
    expect(expandEquipmentIds(["dumbbells"], byId)).toEqual(new Set(["dumbbells"]));
  });

  it("expands through `requires` — landmine implies barbell", () => {
    expect(expandEquipmentIds(["landmine"], byId)).toEqual(new Set(["landmine", "barbell"]));
  });

  it("adds `rack` for anything with requiresRack, even without an explicit `requires`", () => {
    expect(expandEquipmentIds(["pullup"], byId)).toEqual(new Set(["pullup", "rack"]));
  });

  it("expands transitively — jhooks implies barbell, and requiresRack implies rack", () => {
    expect(expandEquipmentIds(["jhooks"], byId)).toEqual(new Set(["jhooks", "barbell", "rack"]));
  });

  it("de-dupes when two ids expand to overlapping sets", () => {
    expect(expandEquipmentIds(["jhooks", "landmine"], byId)).toEqual(new Set(["jhooks", "landmine", "barbell", "rack"]));
  });
});

describe("checkStationClashes", () => {
  it("fails landmine and barbell-in-rack (jhooks) sharing a slot — both need the one barbell", () => {
    const sess = session([
      { section: "Block A", name: "Landmine press" },
      { section: "Block A", name: "Back squat" },
    ]);
    const stn = stations([
      {
        section: "Block A",
        slots: [
          {
            slot: 1,
            assignments: [
              { athlete: "A", exercise: "Landmine press", equipment: ["landmine"] },
              { athlete: "B", exercise: "Back squat", equipment: ["jhooks"] },
            ],
          },
        ],
      },
    ]);
    const errors = checkStationClashes(sess, stn, EQUIPMENT);
    expect(errors.some((e) => e.includes('"barbell"') && e.includes("single-user"))).toBe(true);
  });

  it("fails TRX and pull-up sharing a slot — both occupy the one rack", () => {
    const sess = session([
      { section: "Block B", name: "TRX row" },
      { section: "Block B", name: "Pull-up" },
    ]);
    const stn = stations([
      {
        section: "Block B",
        slots: [
          {
            slot: 1,
            assignments: [
              { athlete: "A", exercise: "TRX row", equipment: ["trx"] },
              { athlete: "B", exercise: "Pull-up", equipment: ["pullup"] },
            ],
          },
        ],
      },
    ]);
    const errors = checkStationClashes(sess, stn, EQUIPMENT);
    expect(errors.some((e) => e.includes('"rack"') && e.includes("single-user"))).toBe(true);
  });

  it("passes two dumbbell stations at once — not single-user, quantity 4 covers it", () => {
    const sess = session([
      { section: "Block C", name: "DB row" },
      { section: "Block C", name: "DB lunge" },
    ]);
    const stn = stations([
      {
        section: "Block C",
        slots: [
          {
            slot: 1,
            assignments: [
              { athlete: "A", exercise: "DB row", equipment: ["dumbbells"] },
              { athlete: "B", exercise: "DB lunge", equipment: ["dumbbells"] },
            ],
          },
        ],
      },
    ]);
    expect(checkStationClashes(sess, stn, EQUIPMENT)).toEqual([]);
  });

  it("fails when usage of a limited (non-single-user) item exceeds its quantity", () => {
    const sess = session([
      { section: "Block C", name: "DB row" },
      { section: "Block C", name: "DB lunge" },
      { section: "Block C", name: "DB press" },
      { section: "Block C", name: "DB curl" },
      { section: "Block C", name: "DB swing" },
    ]);
    const stn = stations([
      {
        section: "Block C",
        slots: [
          {
            slot: 1,
            assignments: [
              { athlete: "A", exercise: "DB row", equipment: ["dumbbells"] },
              { athlete: "B", exercise: "DB lunge", equipment: ["dumbbells"] },
              { athlete: "C", exercise: "DB press", equipment: ["dumbbells"] },
              { athlete: "D", exercise: "DB curl", equipment: ["dumbbells"] },
              { athlete: "E", exercise: "DB swing", equipment: ["dumbbells"] },
            ],
          },
        ],
      },
    ]);
    const errors = checkStationClashes(sess, stn, EQUIPMENT);
    expect(errors.some((e) => e.includes('"dumbbells"') && e.includes("only 4 on hand"))).toBe(true);
  });

  it("fails on an unknown equipment id", () => {
    const sess = session([{ section: "Block A", name: "Mystery move" }]);
    const stn = stations([
      { section: "Block A", slots: [{ slot: 1, assignments: [{ athlete: "A", exercise: "Mystery move", equipment: ["ghost-machine"] }] }] },
    ]);
    const errors = checkStationClashes(sess, stn, EQUIPMENT);
    expect(errors.some((e) => e.includes('unknown equipment id "ghost-machine"'))).toBe(true);
  });

  it("fails when a slot has more athletes than requested", () => {
    const sess = session([
      { section: "Block A", name: "DB row" },
      { section: "Block A", name: "DB lunge" },
      { section: "Block A", name: "DB press" },
    ]);
    const stn = stations([
      {
        section: "Block A",
        slots: [
          {
            slot: 1,
            assignments: [
              { athlete: "A", exercise: "DB row", equipment: ["dumbbells"] },
              { athlete: "B", exercise: "DB lunge", equipment: ["dumbbells"] },
              { athlete: "C", exercise: "DB press", equipment: ["dumbbells"] },
            ],
          },
        ],
      },
    ]);
    expect(checkStationClashes(sess, stn, EQUIPMENT, 2).some((e) => e.includes("3 athletes assigned, only 2 requested"))).toBe(true);
    expect(checkStationClashes(sess, stn, EQUIPMENT, 3)).toEqual([]);
  });

  it("doesn't check athlete count at all when none was requested", () => {
    const sess = session([{ section: "Block A", name: "DB row" }]);
    const stn = stations([{ section: "Block A", slots: [{ slot: 1, assignments: [{ athlete: "A", exercise: "DB row", equipment: ["dumbbells"] }] }] }]);
    expect(checkStationClashes(sess, stn, EQUIPMENT, undefined)).toEqual([]);
  });

  it("fails when a session exercise has no sidecar entry at all", () => {
    const sess = session([{ section: "Block A", name: "Forgotten exercise" }]);
    const stn = stations([]);
    const errors = checkStationClashes(sess, stn, EQUIPMENT);
    expect(errors.some((e) => e.includes('"Block A::Forgotten exercise" has no station assignment'))).toBe(true);
  });

  it("fails when the sidecar names an exercise the session doesn't have — Claude can't dodge the check by inventing an easy one", () => {
    const sess = session([{ section: "Block A", name: "Back squat" }]);
    const stn = stations([
      {
        section: "Block A",
        slots: [{ slot: 1, assignments: [{ athlete: "A", exercise: "Back squat", equipment: ["jhooks"] }, { athlete: "B", exercise: "Easy mode", equipment: [] }] }],
      },
    ]);
    const errors = checkStationClashes(sess, stn, EQUIPMENT);
    expect(errors.some((e) => e.includes('"Block A::Easy mode" isn\'t in the session'))).toBe(true);
  });
});
