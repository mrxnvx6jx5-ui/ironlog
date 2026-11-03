/**
 * Equipment-clash checking for the Malvern FC station-rotation sidecar
 * (`sessions/malvern-fc/<date>.stations.json`) — never published, exists
 * only so scripts/malvern-fc/validate-stations.ts can verify Claude's own
 * station assignments are physically possible with the equipment actually
 * on hand. Pure throughout, matching every other validator in this app —
 * the script does the file I/O, this does the checking.
 */

import type { MalvernFcEquipmentItem } from "@/lib/malvern-fc-rules";

export type StationAssignment = { athlete: string; exercise: string; equipment: string[] };
export type StationSlot = { slot: number; assignments: StationAssignment[] };
export type StationBlock = { section: string; slots: StationSlot[] };
export type StationsSidecar = { blocks: StationBlock[] };

/** The slice of a published session's shape this needs — not the full MalvernFcContent. */
export type SessionForClashCheck = {
  sections: Array<{ name: string; exercises: Array<{ name: string }> }>;
};

/**
 * An assignment's equipment, expanded through `requires` (recursively),
 * plus `rack` if anything in the expanded set occupies it. "barbell in the
 * rack via j-hooks" means an assignment listing just `["jhooks"]` also
 * counts as using `barbell` and `rack` for clash purposes, even though
 * neither was named directly.
 */
export function expandEquipmentIds(ids: string[], byId: Map<string, MalvernFcEquipmentItem>): Set<string> {
  const expanded = new Set<string>();
  const stack = [...ids];
  while (stack.length > 0) {
    const id = stack.pop();
    if (id === undefined || expanded.has(id)) continue;
    expanded.add(id);
    const item = byId.get(id);
    if (item) {
      if (item.requiresRack) stack.push("rack");
      stack.push(...item.requires);
    }
  }
  return expanded;
}

/**
 * Every clash/consistency problem found, as a human-readable list — empty
 * means the sidecar is clean. Checks, per the build plan:
 *   1-2. expand equipment through `requires` (+ rack), count usage per slot
 *   3. fail on a singleUser item used twice, or any item over quantity
 *   4. fail on an unknown equipment id
 *   5. fail if a slot's athlete count exceeds the requested count
 *   6. fail if a session exercise has no sidecar entry, or vice versa —
 *      closes the door on Claude dodging the check by omission
 */
export function checkStationClashes(
  session: SessionForClashCheck,
  stations: StationsSidecar,
  equipment: MalvernFcEquipmentItem[],
  requestedAthletes?: number,
): string[] {
  const byId = new Map(equipment.map((e) => [e.id, e]));
  const errors: string[] = [];

  // Rule 6: every exercise appears in exactly one of (session, sidecar), never just one.
  const sessionKeys = new Set<string>();
  for (const section of session.sections ?? []) {
    for (const ex of section.exercises ?? []) sessionKeys.add(`${section.name}::${ex.name}`);
  }
  const sidecarKeys = new Set<string>();
  for (const block of stations.blocks ?? []) {
    for (const slot of block.slots ?? []) {
      for (const a of slot.assignments ?? []) sidecarKeys.add(`${block.section}::${a.exercise}`);
    }
  }
  for (const key of sessionKeys) {
    if (!sidecarKeys.has(key)) errors.push(`Session exercise "${key}" has no station assignment.`);
  }
  for (const key of sidecarKeys) {
    if (!sessionKeys.has(key)) errors.push(`Station assignment "${key}" isn't in the session.`);
  }

  // Rules 1-5, per slot.
  for (const block of stations.blocks ?? []) {
    for (const slot of block.slots ?? []) {
      const where = `"${block.section}" slot ${slot.slot}`;
      const usage = new Map<string, number>();

      for (const a of slot.assignments ?? []) {
        for (const rawId of a.equipment ?? []) {
          if (!byId.has(rawId)) {
            errors.push(`${where}: unknown equipment id "${rawId}" (athlete ${a.athlete}).`);
          }
        }
        for (const id of expandEquipmentIds(a.equipment ?? [], byId)) {
          usage.set(id, (usage.get(id) ?? 0) + 1);
        }
      }

      for (const [id, count] of usage) {
        const item = byId.get(id);
        if (!item) continue; // already reported as unknown above
        if (item.singleUser && count > 1) {
          errors.push(`${where}: "${id}" is single-user but used ${count} times at once.`);
        } else if (count > item.quantity) {
          errors.push(`${where}: "${id}" used ${count} times but only ${item.quantity} on hand.`);
        }
      }

      const athleteCount = new Set((slot.assignments ?? []).map((a) => a.athlete)).size;
      if (requestedAthletes !== undefined && athleteCount > requestedAthletes) {
        errors.push(`${where}: ${athleteCount} athletes assigned, only ${requestedAthletes} requested.`);
      }
    }
  }

  return errors;
}
