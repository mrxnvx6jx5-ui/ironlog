// Shared entitlement types. Kept in its own module so both the check
// implementation and every caller import the same shape — the real,
// ledger-backed check can be swapped in without touching call sites.

/**
 * The result of an entitlement check. `allowed` gates the action; `reason` is
 * a human-readable explanation surfaced to the client when `allowed` is false
 * (e.g. "No generation credits remaining").
 */
export type EntitlementResult = {
  allowed: boolean;
  reason?: string;
};
