// Data contract between risk/ (quote producer), blockchain/ and the DApp.
// Source of truth: shared/integration-v1.md (draft, QA01). Keep in sync.

/** Final flight outcome as accepted by the oracle (Policy V1 §3). */
export type FlightResult =
  | { kind: "Arrived"; arrivalDelayMinutes: number }
  | { kind: "Cancelled" }
  | { kind: "Diverted" };

/** One scheduled flight (shared/integration-v1.md §3.3). */
export interface Flight {
  /** Readable key: CARRIER-NNNN-ORIGIN-DEST-YYYY-MM-DD (local departure date). */
  flightKey: string;
  /** On-chain id: keccak256(utf8(flightKey)), bytes32 hex. */
  flightId: string;
  carrier: string;
  carrierName: string;
  flightNumber: string;
  origin: string;
  originCity: string;
  /** IANA time zone of the departure airport, used for local-time display. */
  originTimeZone: string;
  destination: string;
  destinationCity: string;
  destinationTimeZone: string;
  /** Scheduled departure, Unix seconds (UTC). Locked on-chain at registration. */
  scheduledDepartureUtc: number;
  /** Scheduled arrival, Unix seconds (UTC). Arrival delay is measured against it. */
  scheduledArrivalUtc: number;
  /** Final result if the oracle has already recorded one, otherwise null. */
  finalResult: FlightResult | null;
}

/** EIP-712 domain of the quote signature (shared/integration-v1.md §3.4). */
export interface QuoteDomain {
  name: string;
  version: string;
  chainId: number;
  /** Null while no contract address is configured (preview only). */
  verifyingContract: string | null;
}

/** Signed EIP-712 message. Wei values are decimal integer strings in JSON. */
export interface QuoteMessage {
  /** Null only for previews before a wallet is connected; signed quotes always bind a buyer. */
  buyer: string | null;
  flightId: string;
  scheduledDepartureUtc: number;
  premiumWei: string;
  payoutWei: string;
  delayThresholdMinutes: number;
  purchaseDeadlineUtc: number;
  issuedAtUtc: number;
  expiresAtUtc: number;
  nonce: string;
  policyVersion: string;
  modelVersion: string;
}

export interface Quote {
  domain: QuoteDomain;
  message: QuoteMessage;
  /** Unsigned, display-only fields. */
  display: { flightKey: string; probability: string; safetyLoading?: string };
  /** Null for sample quotes that no signer has signed yet. */
  signature: string | null;
}
