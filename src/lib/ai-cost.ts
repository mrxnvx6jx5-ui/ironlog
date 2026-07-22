// Estimated cost of one AI program generation, surfaced to the user on the
// generator so they know a call isn't free. This is a *documented estimate*,
// not a metered charge — token usage is only logged, never persisted, so there
// is no historical average to draw from (see src/app/api/ai/route.ts).
//
// The number is: average per-call cost across the two speed presets, plus a
// 30% margin, converted to AUD and rounded UP to the next whole dollar.

// USD per 1M tokens, from the Claude pricing reference. The generator offers
// two speeds (src/app/api/ai/route.ts → MODELS): "quick" runs Sonnet 5,
// "detailed" runs Opus 4.8. Sonnet 5 is on introductory pricing ($2/$10)
// through 2026-08-31 — revert to $3/$15 after that.
const MODEL_PRICING = {
  "claude-opus-4-8": { input: 5, output: 25 }, // detailed
  "claude-sonnet-5": { input: 2, output: 10 }, // quick (intro pricing)
} as const;

// Cache reads bill at ~0.1x the input rate.
const CACHE_READ_MULTIPLIER = 0.1;

// Estimated tokens for a typical generation. The system prefix (periodisation
// methodology + the full LibraryExercise catalogue) is cached and shared across
// requests, so on the common path it bills as a cache read; per-user athlete
// context and the program JSON output are billed in full.
const TOKENS = {
  cachedSystemRead: 22_000, // methodology + exercise catalogue, served from cache
  athleteInput: 3_000, // per-user program / feedback / log / preference context
  output: 8_000, // a multi-week program as JSON
} as const;

// Margin applied on top of raw model cost.
const MARGIN = 0.3;

// Approximate USD→AUD rate. Update if it drifts materially; the round-up to a
// whole dollar absorbs day-to-day movement.
const USD_TO_AUD = 1.53;

/** Raw model cost (USD) of a single call at the given model's pricing. */
function callCostUSD(pricing: { input: number; output: number }): number {
  const perMillion = 1_000_000;
  return (
    (TOKENS.cachedSystemRead * pricing.input * CACHE_READ_MULTIPLIER) / perMillion +
    (TOKENS.athleteInput * pricing.input) / perMillion +
    (TOKENS.output * pricing.output) / perMillion
  );
}

/** Average raw cost (USD) across the two speed presets. */
export function averageCallCostUSD(): number {
  const costs = Object.values(MODEL_PRICING).map(callCostUSD);
  return costs.reduce((a, b) => a + b, 0) / costs.length;
}

/**
 * The user-facing estimate: average call cost + 30% margin, in AUD, rounded UP
 * to the next whole dollar. Sub-dollar costs therefore surface as A$1.
 */
export function estimatedProgramCostAUD(): number {
  const withMargin = averageCallCostUSD() * (1 + MARGIN);
  return Math.ceil(withMargin * USD_TO_AUD);
}
