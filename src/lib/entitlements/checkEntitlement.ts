import type { EntitlementResult } from "./types";

/**
 * Decide whether `userId` may perform `action` (e.g. "generate_program").
 *
 * TODO: STUB — replace with ledger/credit lookup when payment is implemented.
 * Do not add payment logic to callers. The whole point of this module is that
 * the real, entitlement-ledger-backed implementation drops in here with zero
 * changes to the routes that call it: same signature, same return shape.
 * When payment lands, this will read the entitlement ledger (Stripe web +
 * Apple IAP both write to it) and return { allowed: false, reason } when the
 * user has no remaining credits/subscription for `action`.
 */
export async function checkEntitlement(
  userId: string,
  action: string,
): Promise<EntitlementResult> {
  // Referenced only so the stub keeps the real signature without tripping
  // no-unused-vars; the ledger lookup will use both.
  void userId;
  void action;
  return { allowed: true };
}
