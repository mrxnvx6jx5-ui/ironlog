// Estimated energy expenditure for a logged session. This is a fallback used
// when no device metrics are available — a future release will prefer Apple
// Health / Apple Watch active-energy data over this estimate.
//
// MET-based: kcal = MET × 3.5 × bodyweightKg / 200 × minutes, adjusted for sex,
// converted to kilojoules. Pure + unit-testable.

export type EnergyInput = {
  sex: string | null | undefined;
  bodyweightKg: number | null | undefined;
  durationSeconds: number;
  met?: number; // defaults to moderate resistance training
};

/** Estimated energy expended, in kilojoules (rounded). */
export function estimateEnergyKJ({ sex, bodyweightKg, durationSeconds, met = 5 }: EnergyInput): number {
  const weight = bodyweightKg && bodyweightKg > 0 ? bodyweightKg : 75; // assume 75 kg if unknown
  const minutes = Math.max(0, durationSeconds) / 60;
  const kcal = (met * 3.5 * weight) / 200 * minutes;
  // Women expend ~10% less at the same weight/activity (body-composition);
  // 0.95 midpoint when sex is unknown.
  const sexFactor = sex === "female" ? 0.9 : sex === "male" ? 1.0 : 0.95;
  return Math.round(kcal * sexFactor * 4.184);
}
