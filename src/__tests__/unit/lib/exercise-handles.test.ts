import { describe, expect, it } from "vitest";
import {
  buildCatalogue,
  handleFor,
  resolveExerciseId,
  resolveProgramHandles,
  type CatalogueRow,
} from "@/lib/programs/exercise-handles";

/**
 * The round trip is the contract: a handle shown to the model must resolve back
 * to exactly the row it was built from, and anything that doesn't resolve must
 * stay unresolved so the route's library check rejects it. A bug that silently
 * mapped a handle to the wrong row would swap one exercise for another in a
 * real training program without anything failing, so that is tested directly.
 */

const rows: CatalogueRow[] = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Back Squat", muscleGroup: "quads", equipment: "barbell", category: "resistance" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Bench Press", muscleGroup: "chest", equipment: "barbell", category: "resistance" },
  { id: "33333333-3333-4333-8333-333333333333", name: "Plank", muscleGroup: null, equipment: null, category: "resistance" },
];

function program(ids: string[]) {
  return {
    name: "Block",
    sessions: [{ sections: [{ exercises: ids.map((libraryExerciseId) => ({ libraryExerciseId, sets: 3 })) }] }],
  };
}

describe("buildCatalogue", () => {
  it("numbers handles from 1 and renders one line per exercise", () => {
    const { text } = buildCatalogue(rows);
    expect(text.split("\n")).toEqual([
      "E1 | Back Squat [quads / barbell] (weights)",
      "E2 | Bench Press [chest / barbell] (weights)",
      "E3 | Plank [- / -] (weights)",
    ]);
  });

  it("labels an exercise with every type it qualifies for", () => {
    const multi: CatalogueRow[] = [
      { id: "id-1", name: "Bodyweight Squat", muscleGroup: "quads", equipment: "bodyweight", category: "resistance" },
      { id: "id-2", name: "Child's Pose", muscleGroup: "back", equipment: "bodyweight", category: "mobility", disciplines: ["yoga"] },
    ];
    const { text } = buildCatalogue(multi);
    // Bodyweight + resistance qualifies both weights (category) and hiit
    // (any bodyweight exercise) — see training-types.ts.
    expect(text).toContain("(weights,hiit)");
    expect(text).toContain("(hiit,yoga,mobility)");
  });

  it("keeps no UUID anywhere in the prompt text — the whole point of the change", () => {
    const { text } = buildCatalogue(rows);
    for (const row of rows) expect(text).not.toContain(row.id);
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i);
  });

  it("maps every handle back to the row it was built from", () => {
    const { idForHandle } = buildCatalogue(rows);
    rows.forEach((row, i) => expect(idForHandle.get(handleFor(i))).toBe(row.id));
    expect(idForHandle.size).toBe(rows.length);
  });

  it("handles an empty library without producing a stray blank line", () => {
    expect(buildCatalogue([])).toEqual({ text: "", idForHandle: new Map() });
  });
});

describe("resolveExerciseId", () => {
  const { idForHandle } = buildCatalogue(rows);

  it("resolves a handle to its library id", () => {
    expect(resolveExerciseId("E2", idForHandle)).toBe(rows[1].id);
  });

  it("tolerates the case and whitespace slips a model actually makes", () => {
    for (const written of ["e2", " E2 ", "\nE2", "e2  "]) {
      expect(resolveExerciseId(written, idForHandle)).toBe(rows[1].id);
    }
  });

  it("returns an unknown handle unchanged rather than guessing", () => {
    // Must NOT fall back to a nearby row — it has to reach the library check
    // and be rejected there.
    expect(resolveExerciseId("E999", idForHandle)).toBe("E999");
    expect(resolveExerciseId("not-a-handle", idForHandle)).toBe("not-a-handle");
    expect(resolveExerciseId("", idForHandle)).toBe("");
  });

  it("passes a real library id straight through", () => {
    expect(resolveExerciseId(rows[0].id, idForHandle)).toBe(rows[0].id);
  });

  it("does not treat a bare number as a handle", () => {
    expect(resolveExerciseId("2", idForHandle)).toBe("2");
  });
});

describe("resolveProgramHandles", () => {
  const { idForHandle } = buildCatalogue(rows);

  it("rewrites every nested exercise id", () => {
    const out = resolveProgramHandles(program(["E1", "E3"]), idForHandle);
    expect(out.sessions[0].sections[0].exercises.map((e) => e.libraryExerciseId)).toEqual([
      rows[0].id,
      rows[2].id,
    ]);
  });

  it("preserves the other exercise fields", () => {
    const out = resolveProgramHandles(program(["E1"]), idForHandle);
    expect(out.sessions[0].sections[0].exercises[0]).toMatchObject({ sets: 3 });
  });

  it("preserves top-level program fields", () => {
    expect(resolveProgramHandles(program(["E1"]), idForHandle).name).toBe("Block");
  });

  it("leaves an unresolvable handle in place so the library check rejects it", () => {
    const out = resolveProgramHandles(program(["E1", "E999"]), idForHandle);
    const ids = out.sessions[0].sections[0].exercises.map((e) => e.libraryExerciseId);
    expect(ids).toEqual([rows[0].id, "E999"]);
    // The route's validIds set is built from the same rows, so this fails it.
    expect(new Set(rows.map((r) => r.id)).has(ids[1])).toBe(false);
  });

  it("does not mutate the parsed input, which is still logged on rejection", () => {
    const input = program(["E1"]);
    resolveProgramHandles(input, idForHandle);
    expect(input.sessions[0].sections[0].exercises[0].libraryExerciseId).toBe("E1");
  });

  it("survives a program with no sessions or empty sections", () => {
    expect(resolveProgramHandles({ sessions: [] }, idForHandle).sessions).toEqual([]);
    const empty = resolveProgramHandles({ sessions: [{ sections: [] }] }, idForHandle);
    expect(empty.sessions[0].sections).toEqual([]);
  });
});

describe("round trip at library scale", () => {
  it("maps 834 handles back to the right rows, including the boundaries", () => {
    const many: CatalogueRow[] = Array.from({ length: 834 }, (_, i) => ({
      id: `id-${i}`,
      name: `Exercise ${i}`,
      muscleGroup: "m",
      equipment: "e",
      category: "resistance",
    }));
    const { text, idForHandle } = buildCatalogue(many);

    expect(idForHandle.get("E1")).toBe("id-0");
    expect(idForHandle.get("E834")).toBe("id-833");
    // E8 and E83 must not be confused with prefixes of E834.
    expect(idForHandle.get("E8")).toBe("id-7");
    expect(idForHandle.get("E83")).toBe("id-82");
    expect(text.split("\n")).toHaveLength(834);

    for (const [handle, id] of idForHandle) {
      expect(resolveExerciseId(handle, idForHandle)).toBe(id);
    }
  });
});
