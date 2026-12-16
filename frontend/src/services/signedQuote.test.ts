import { describe, expect, it } from "vitest";
import { Wallet } from "ethers";
import { listFlights, requestQuote } from "./quoteService";
import { parseSignedQuote, quoteContextError, quoteTypes } from "./signedQuote";

describe("signed quote intake", () => {
  it("accepts a signed quote only for the matching active wallet and deployment", async () => {
    const buyer = Wallet.createRandom().address;
    const signer = Wallet.createRandom();
    const flight = listFlights()[0];
    const address = Wallet.createRandom().address;
    const now = flight.scheduledDepartureUtc - 90_000;
    const sample = await requestQuote({ flightKey: flight.flightKey, buyer, contractAddress: address, chainId: 31337, now });
    const signature = await signer.signTypedData(sample.domain, quoteTypes, sample.message);
    const signed = parseSignedQuote(JSON.stringify({ ...sample, signature }));
    expect(signed.display.safetyLoading).toBe("0");
    const display = { ...signed.display, safetyLoading: "0.00" };
    expect(parseSignedQuote(JSON.stringify({ ...signed, display })).display.safetyLoading).toBe("0.00");
    for (const safetyLoading of ["0.2", "-1"]) {
      expect(() => parseSignedQuote(JSON.stringify({ ...signed, display: { ...display, safetyLoading } })))
        .toThrow(/phụ phí bằng 0/);
    }
    expect(signed.message.premiumWei).toBe("500000000000000");
    expect(quoteContextError(signed, flight, buyer, 31337, address, now)).toBeNull();
    expect(quoteContextError(signed, flight, Wallet.createRandom().address, 31337, address, now)).toMatch(/ví/);
    expect(quoteContextError(signed, flight, buyer, 31337, address, signed.message.expiresAtUtc)).toMatch(/hết hạn/);
    expect(() => parseSignedQuote(JSON.stringify({ ...sample, signature: null }))).toThrow();
    expect(() => parseSignedQuote(JSON.stringify({ ...signed, message: { ...signed.message, premiumWei: 1 } }))).toThrow();
  });
});
