// Policy V1 constants and rules (docs/insurance-policy-v1.md).
// The contract is the final authority; these helpers only drive the UI.
import { parseUnits } from "ethers";

export const POLICY_VERSION = "V1";
/** 0.01 test ETH. */
export const PAYOUT_WEI = 10n ** 16n;
export const DELAY_THRESHOLD_MINUTES = 120;
/** Purchase must be confirmed strictly earlier than departure − 24 h. */
export const PURCHASE_CUTOFF_SECONDS = 24 * 60 * 60;
/** A quote is valid for at most 15 minutes from issuance. */
export const QUOTE_TTL_SECONDS = 15 * 60;

const PROBABILITY_DECIMALS = 18;
const ONE = 10n ** BigInt(PROBABILITY_DECIMALS);

/**
 * premiumWei = max(1, ceil(p × payoutWei)), exact integer arithmetic.
 * `probability` is a decimal string in [0, 1] (no floats, so no rounding drift).
 */
export function premiumFromProbability(probability: string, payoutWei: bigint = PAYOUT_WEI): bigint {
  const p = parseUnits(probability, PROBABILITY_DECIMALS);
  if (p < 0n || p > ONE) {
    throw new RangeError(`Probability must be within [0, 1], got ${probability}`);
  }
  const numerator = p * payoutWei;
  const ceil = (numerator + ONE - 1n) / ONE;
  return ceil < 1n ? 1n : ceil;
}

export function purchaseDeadline(scheduledDepartureUtc: number): number {
  return scheduledDepartureUtc - PURCHASE_CUTOFF_SECONDS;
}

/** Quote expiry: 15 minutes after issuance, but never after the purchase deadline. */
export function quoteExpiry(issuedAtUtc: number, scheduledDepartureUtc: number): number {
  return Math.min(issuedAtUtc + QUOTE_TTL_SECONDS, purchaseDeadline(scheduledDepartureUtc));
}

export type PurchaseBlock =
  | "flight-finalized"
  | "deadline-passed"
  | "quote-expired";

/**
 * Why a purchase would be rejected at chain time `now`, or null if the time
 * rules allow it. Mirrors Policy V1 §1: confirmations exactly at a deadline fail.
 */
export function purchaseBlockReason(
  now: number,
  flight: { scheduledDepartureUtc: number; finalResult: unknown },
  quote: { expiresAtUtc: number } | null,
): PurchaseBlock | null {
  if (flight.finalResult !== null) return "flight-finalized";
  if (now >= purchaseDeadline(flight.scheduledDepartureUtc)) return "deadline-passed";
  if (quote && now >= quote.expiresAtUtc) return "quote-expired";
  return null;
}

export type ExpectedOutcome = "payout" | "no-payout";

/** Expected settlement for a final result under Policy V1. */
export function expectedOutcome(result: {
  kind: "Arrived" | "Cancelled" | "Diverted";
  arrivalDelayMinutes?: number;
}): ExpectedOutcome {
  if (result.kind === "Cancelled") return "payout";
  if (result.kind === "Diverted") return "no-payout";
  return (result.arrivalDelayMinutes ?? 0) >= DELAY_THRESHOLD_MINUTES ? "payout" : "no-payout";
}
