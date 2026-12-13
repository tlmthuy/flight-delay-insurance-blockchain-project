// Quote source for the DApp. Today it issues UNSIGNED sample quotes from the
// local fixture; replace `requestQuote` with a call to the risk/ quote service
// (NG07) that returns the same `Quote` shape (shared/integration-v1.md §3.4).
import { hexlify, randomBytes } from "ethers";
import fixture from "../fixtures/flights.json";
import type { Flight, Quote } from "../types";
import {
  DELAY_THRESHOLD_MINUTES,
  PAYOUT_WEI,
  POLICY_VERSION,
  premiumFromProbability,
  purchaseDeadline,
  quoteExpiry,
} from "../lib/policyV1";

export type FixtureFlight = Flight & { probability: string };

const flights = fixture.flights as FixtureFlight[];

export const QUOTE_DOMAIN_NAME = "ANTsFlightInsurance";
export const QUOTE_DOMAIN_VERSION = "1";
export const SAMPLE_MODEL_VERSION = "sample-fixture";

export function listFlights(): FixtureFlight[] {
  return flights;
}

export interface QuoteRequest {
  flightKey: string;
  buyer: string | null;
  chainId: number;
  contractAddress: string | null;
  /** Chain time used as the issuance moment. */
  now: number;
}

export async function requestQuote(req: QuoteRequest, catalog = flights): Promise<Quote> {
  const flight = catalog.find((f) => f.flightKey === req.flightKey);
  if (!flight) throw new Error(`Unknown flight ${req.flightKey}`);

  return {
    domain: {
      name: QUOTE_DOMAIN_NAME,
      version: QUOTE_DOMAIN_VERSION,
      chainId: req.chainId,
      verifyingContract: req.contractAddress,
    },
    message: {
      buyer: req.buyer,
      flightId: flight.flightId,
      scheduledDepartureUtc: flight.scheduledDepartureUtc,
      premiumWei: premiumFromProbability(flight.probability).toString(),
      payoutWei: PAYOUT_WEI.toString(),
      delayThresholdMinutes: DELAY_THRESHOLD_MINUTES,
      purchaseDeadlineUtc: purchaseDeadline(flight.scheduledDepartureUtc),
      issuedAtUtc: req.now,
      expiresAtUtc: quoteExpiry(req.now, flight.scheduledDepartureUtc),
      nonce: hexlify(randomBytes(32)),
      policyVersion: POLICY_VERSION,
      modelVersion: SAMPLE_MODEL_VERSION,
    },
    display: { flightKey: flight.flightKey, probability: flight.probability },
    signature: null,
  };
}
