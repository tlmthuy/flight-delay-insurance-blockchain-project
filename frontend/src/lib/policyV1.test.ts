import { describe, expect, it } from "vitest";
import {
  PAYOUT_WEI,
  expectedOutcome,
  premiumFromProbability,
  purchaseBlockReason,
  purchaseDeadline,
  quoteExpiry,
} from "./policyV1";

describe("premiumFromProbability (Policy V1 §2)", () => {
  it("matches the Policy V1 example: p = 5% gives 0.0005 ETH", () => {
    expect(premiumFromProbability("0.05")).toBe(5n * 10n ** 14n);
  });

  it("rounds up to the next wei", () => {
    // 1e-17 × 1e16 = 0.1 wei → 1 wei
    expect(premiumFromProbability("0.00000000000000001")).toBe(1n);
    // 1/3 × 1e16 = 3333333333333333.33… → …334
    expect(premiumFromProbability("0.333333333333333333")).toBe(3333333333333334n);
  });

  it("charges at least 1 wei when p = 0", () => {
    expect(premiumFromProbability("0")).toBe(1n);
  });

  it("charges the full payout when p = 1", () => {
    expect(premiumFromProbability("1")).toBe(PAYOUT_WEI);
  });

  it("rejects probabilities outside [0, 1]", () => {
    expect(() => premiumFromProbability("1.01")).toThrow(RangeError);
    expect(() => premiumFromProbability("-0.1")).toThrow(RangeError);
  });
});

describe("purchase window (Policy V1 §1)", () => {
  const departure = 1_800_000_000;
  const deadline = purchaseDeadline(departure);
  const open = { scheduledDepartureUtc: departure, finalResult: null };

  it("deadline is exactly 24 h before departure", () => {
    expect(departure - deadline).toBe(86_400);
  });

  it("allows one second before the deadline", () => {
    expect(purchaseBlockReason(deadline - 1, open, null)).toBeNull();
  });

  it("rejects exactly at the deadline", () => {
    expect(purchaseBlockReason(deadline, open, null)).toBe("deadline-passed");
  });

  it("rejects a flight that already has a final result, even before the deadline", () => {
    const cancelled = { ...open, finalResult: { kind: "Cancelled" } };
    expect(purchaseBlockReason(deadline - 3600, cancelled, null)).toBe("flight-finalized");
  });

  it("rejects an expired quote, including exactly at expiry", () => {
    const quote = { expiresAtUtc: deadline - 100 };
    expect(purchaseBlockReason(deadline - 101, open, quote)).toBeNull();
    expect(purchaseBlockReason(deadline - 100, open, quote)).toBe("quote-expired");
  });
});

describe("quoteExpiry", () => {
  const departure = 1_800_000_000;

  it("lasts 15 minutes when far from the deadline", () => {
    const issued = departure - 3 * 86_400;
    expect(quoteExpiry(issued, departure)).toBe(issued + 900);
  });

  it("never outlives the purchase deadline", () => {
    const issued = purchaseDeadline(departure) - 300;
    expect(quoteExpiry(issued, departure)).toBe(purchaseDeadline(departure));
  });
});

describe("expectedOutcome (acceptance table, Policy V1 §5)", () => {
  it.each([
    [-15, "no-payout"],
    [119, "no-payout"],
    [120, "payout"],
    [121, "payout"],
  ] as const)("arrived %i minutes late → %s", (delay, outcome) => {
    expect(expectedOutcome({ kind: "Arrived", arrivalDelayMinutes: delay })).toBe(outcome);
  });

  it("cancelled pays, diverted does not", () => {
    expect(expectedOutcome({ kind: "Cancelled" })).toBe("payout");
    expect(expectedOutcome({ kind: "Diverted" })).toBe("no-payout");
  });
});
