import { describe, expect, it } from "vitest";
import { formatAirportTime, formatDuration, formatEth } from "./format";
import { purchaseBlockers } from "./purchaseGate";

describe("formatEth", () => {
  it("formats wei strings without float drift", () => {
    expect(formatEth("500000000000000")).toBe("0.0005");
    expect(formatEth(10n ** 16n)).toBe("0.01");
    expect(formatEth("1")).toBe("0.000000000000000001");
    expect(formatEth(10n ** 18n)).toBe("1");
  });
});

describe("formatAirportTime", () => {
  it("shows local time at the airport, not the browser time zone", () => {
    // 2026-12-20T13:00:00Z = 08:00 in New York (EST, UTC−5)
    const ts = Date.parse("2026-12-20T13:00:00Z") / 1000;
    expect(formatAirportTime(ts, "America/New_York")).toMatch(/^20\/12\/2026 08:00/);
    expect(formatAirportTime(ts, "America/Los_Angeles")).toMatch(/^20\/12\/2026 05:00/);
  });
});

describe("formatDuration", () => {
  it("covers day, hour and minute ranges", () => {
    expect(formatDuration(2 * 86400 + 3 * 3600)).toBe("2 ngày 3 giờ");
    expect(formatDuration(3600 + 5 * 60)).toBe("1 giờ 5 phút");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(-10)).toBe("0:00");
  });
});

describe("purchaseBlockers", () => {
  const ready = {
    account: "0x00000000000000000000000000000000000000Aa",
    isCorrectChain: true,
    timeBlock: null,
    contractAddress: "0x0000000000000000000000000000000000000001",
    quoteSigned: true,
    quoteBuyer: "0x00000000000000000000000000000000000000aa",
  };

  it("is empty when everything is ready (buyer match is case-insensitive)", () => {
    expect(purchaseBlockers(ready)).toEqual([]);
  });

  it("lists every missing prerequisite", () => {
    const reasons = purchaseBlockers({ ...ready, account: null, contractAddress: null, quoteSigned: false });
    expect(reasons).toHaveLength(3);
  });

  it("flags a wrong network before checking the quote buyer", () => {
    expect(purchaseBlockers({ ...ready, isCorrectChain: false, quoteBuyer: null })).toEqual(["Ví đang ở sai mạng."]);
  });

  it("flags a quote issued for another wallet", () => {
    expect(purchaseBlockers({ ...ready, quoteBuyer: "0x0000000000000000000000000000000000000002" })).toHaveLength(1);
  });
});
