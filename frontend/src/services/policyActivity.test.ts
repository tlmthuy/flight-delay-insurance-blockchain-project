import { describe, expect, it } from "vitest";
import { summarizePolicyEvents } from "./policyActivity";

describe("policy activity", () => {
  it("counts both settlements in a batch and sorts newest events first", () => {
    const result = summarizePolicyEvents([
      { name: "PolicySettled", policyId: "1", hash: "batch", block: 8, index: 1 },
      { name: "PolicyPurchased", policyId: "1", hash: "buy", block: 6, index: 0 },
      { name: "PolicySettled", policyId: "2", hash: "batch", block: 8, index: 2 },
    ]);
    expect(result.counts).toEqual({ PolicyPurchased: 1, PolicySettled: 2, PayoutWithdrawn: 0 });
    expect(result.recent.map((event) => event.policyId)).toEqual(["2", "1", "1"]);
  });

  it("shows no events or counts for an empty window", () => {
    expect(summarizePolicyEvents([])).toEqual({
      counts: { PolicyPurchased: 0, PolicySettled: 0, PayoutWithdrawn: 0 }, recent: [],
    });
  });
});
