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

// Rough moderate-effort speeds (km/h) by activity keyword — a placeholder until
// Apple Health / Apple Watch supplies real distance.
const PACE_KMH: [RegExp, number][] = [
  [/sprint/i, 12],
  [/run|jog/i, 9],
  [/incline walk|walk|march/i, 5.5],
  [/treadmill/i, 8],
  [/cycl|bike|spin|assault|air ?bike/i, 22],
  [/row|ski ?erg/i, 12],
  [/elliptical|arc trainer/i, 8],
  [/stair|step ?mill|climber/i, 4],
  [/swim/i, 3.2],
  [/skater|jump rope|jacob/i, 6],
];

function paceFor(name: string): number | null {
  for (const [re, kmh] of PACE_KMH) if (re.test(name)) return kmh;
  return null;
}

/**
 * Estimated distance (km, 1 dp) for a cardio session — the average moderate
 * pace of its recognised cardio exercises over the session duration. Returns 0
 * when no distance-based activity is recognised.
 */
export function estimateDistanceKm(cardioNames: string[], durationSeconds: number): number {
  const paces = cardioNames.map(paceFor).filter((p): p is number => p != null && p > 0);
  if (paces.length === 0) return 0;
  const avg = paces.reduce((a, b) => a + b, 0) / paces.length;
  return Math.round(avg * (Math.max(0, durationSeconds) / 3600) * 10) / 10;
}
