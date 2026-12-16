import { describe, expect, it } from "vitest";
import { id } from "ethers";
import { listFlights, requestQuote } from "./quoteService";
import { purchaseDeadline } from "../lib/policyV1";

// Conventions from shared/integration-v1.md §3.2–3.4.
const FLIGHT_KEY = /^[A-Z0-9]{2}-\d{4}-[A-Z]{3}-[A-Z]{3}-\d{4}-\d{2}-\d{2}$/;

describe("fixture follows the flight identity convention", () => {
  it.each(listFlights().map((f) => [f.flightKey, f] as const))("%s", (_key, flight) => {
    expect(flight.flightKey).toMatch(FLIGHT_KEY);
    expect(flight.flightId).toBe(id(flight.flightKey));
    expect(flight.flightKey.split("-")[1]).toBe(flight.flightNumber.padStart(4, "0"));
    // The date in the key is the local departure date at the origin airport.
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: flight.originTimeZone }).format(
      new Date(flight.scheduledDepartureUtc * 1000),
    );
    expect(flight.flightKey.endsWith(localDate)).toBe(true);
  });
});

describe("requestQuote (sample)", () => {
  const flight = listFlights()[0];
  const buyer = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

  it("binds buyer, flightId and departure, with wei as integer strings", async () => {
    const now = purchaseDeadline(flight.scheduledDepartureUtc) - 7 * 86400;
    const quote = await requestQuote({ flightKey: flight.flightKey, buyer, chainId: 31337, contractAddress: null, now });
    expect(quote.domain).toMatchObject({ name: "ANTsFlightInsurance", version: "1", chainId: 31337 });
    expect(quote.message).toMatchObject({
      buyer,
      flightId: flight.flightId,
      scheduledDepartureUtc: flight.scheduledDepartureUtc,
      payoutWei: "10000000000000000",
      delayThresholdMinutes: 120,
      policyVersion: "V1",
      issuedAtUtc: now,
      expiresAtUtc: now + 900,
    });
    expect(quote.message.premiumWei).toMatch(/^\d+$/);
    expect(quote.message.nonce).toMatch(/^0x[0-9a-f]{64}$/);
    expect(quote.signature).toBeNull();
  });

  it("issues a fresh nonce each time", async () => {
    const req = { flightKey: flight.flightKey, buyer, chainId: 31337, contractAddress: null, now: 0 };
    const [a, b] = await Promise.all([requestQuote(req), requestQuote(req)]);
    expect(a.message.nonce).not.toBe(b.message.nonce);
  });
});
