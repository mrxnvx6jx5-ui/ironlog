/**
 * The Malvern FC generation rules — equipment, constraints, programming
 * principles — editable at /admin/malvern-fc/rules, read by the generation
 * workflow's scripts/malvern-fc/fetch-rules.ts, stored append-only in
 * MalvernFcRule (prisma/migrations/add_malvern_fc_rules.sql; current rules
 * = highest `version`, a row is never updated or deleted).
 *
 * This is a DIFFERENT schema from src/lib/malvern-fc.ts's
 * malvernFcContentSchema: that one validates a published WEEK (the output);
 * this one validates the STANDING RULES a generation run is given to work
 * from (the input). Confusing the two would let a rules edit silently
 * accept something shaped like a week, or vice versa.
 */

import { z } from "zod";

export const malvernFcEquipmentItemSchema = z.object({
  /** Stable slug, referenced by other rows' `requires` and by the generated session's .stations.json sidecar. */
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(80),
  quantity: z.number().int().min(1),
  /** One person at a time, regardless of quantity (e.g. the rack is one physical rack even if quantity were ever raised). */
  singleUser: z.boolean(),
  /** Occupies the rack while in use — can't be paired in the same slot with another rack-dependent item. */
  requiresRack: z.boolean(),
  /** Other equipment ids this item needs to function (e.g. the landmine needs a barbell). */
  requires: z.array(z.string()),
  notes: z.string().max(300),
});

export const malvernFcRulesConfigSchema = z
  .object({
    session: z.object({
      durationMinMinutes: z.number().int().min(1),
      durationMaxMinutes: z.number().int().min(1),
      athletesMin: z.number().int().min(1),
      athletesMax: z.number().int().min(1),
      ageRange: z.string().max(20),
    }),
    equipment: z.array(malvernFcEquipmentItemSchema).max(60),
    athleteContext: z.string().max(4000),
    programmingPrinciples: z.string().max(4000),
    repeatWindowWeeks: z.number().int().min(1).max(52),
    model: z.string().min(1).max(80),
    maxTurns: z.number().int().min(1).max(200),
  })
  .superRefine((cfg, ctx) => {
    // An equipment row can't `require` an id that doesn't exist — the
    // clash-checker (validate-stations.ts) would silently treat an unknown
    // id as "no requirement" otherwise, defeating the whole point of the field.
    const ids = new Set(cfg.equipment.map((e) => e.id));
    cfg.equipment.forEach((e, i) => {
      e.requires.forEach((r, j) => {
        if (!ids.has(r)) {
          ctx.addIssue({
            code: "custom",
            path: ["equipment", i, "requires", j],
            message: `Unknown equipment id "${r}"`,
          });
        }
      });
    });
    // Duplicate ids would make `requires: ["foo"]` ambiguous about which
    // row it means, and silently let the second row shadow the first in
    // any id -> row lookup.
    const seen = new Set<string>();
    cfg.equipment.forEach((e, i) => {
      if (seen.has(e.id)) {
        ctx.addIssue({ code: "custom", path: ["equipment", i, "id"], message: `Duplicate equipment id "${e.id}"` });
      }
      seen.add(e.id);
    });
  });

export type MalvernFcEquipmentItem = z.infer<typeof malvernFcEquipmentItemSchema>;
export type MalvernFcRulesConfig = z.infer<typeof malvernFcRulesConfigSchema>;
